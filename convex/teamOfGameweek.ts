import { v, type Infer } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import {
  findBestGameweekSquad,
  type GameweekScoringSlot,
} from "./bestGameweekSquad";
import { standardSquadRoleMultiplier } from "./fantasySquadScoring";
import {
  FANTASY_GOALKEEPERS_PER_RESERVE_GROUP,
  FANTASY_GOALKEEPERS_PER_STARTING_GROUP,
  FANTASY_MAX_PLAYERS_PER_CLUB,
  FANTASY_STARTING_SLOTS,
  FANTASY_SQUAD_SIZE,
  FANTASY_UNIVERSALS_PER_BENCH_GROUP,
  FANTASY_UNIVERSALS_PER_RESERVE_GROUP,
  FANTASY_UNIVERSALS_PER_STARTING_GROUP,
} from "./fantasyRoster";
import {
  bestGameweekSquadValidator,
  gameweekMarketPlayerValidator,
} from "./validators";

type MarketPlayer = Infer<typeof gameweekMarketPlayerValidator>;
type BestSquad = Infer<typeof bestGameweekSquadValidator>;

const SLOTS: GameweekScoringSlot[] = [
  {
    role: "starter",
    position: "goalkeeper",
    count: FANTASY_GOALKEEPERS_PER_STARTING_GROUP,
    multiplier: standardSquadRoleMultiplier("starter"),
  },
  {
    role: "starter",
    position: "universal",
    count: FANTASY_UNIVERSALS_PER_STARTING_GROUP,
    multiplier: standardSquadRoleMultiplier("starter"),
  },
  {
    role: "bench",
    position: "universal",
    count: FANTASY_UNIVERSALS_PER_BENCH_GROUP,
    multiplier: standardSquadRoleMultiplier("bench"),
  },
  {
    role: "reserve",
    position: "goalkeeper",
    count: FANTASY_GOALKEEPERS_PER_RESERVE_GROUP,
    multiplier: standardSquadRoleMultiplier("reserve"),
  },
  {
    role: "reserve",
    position: "universal",
    count: FANTASY_UNIVERSALS_PER_RESERVE_GROUP,
    multiplier: standardSquadRoleMultiplier("reserve"),
  },
];

export const BEST_SQUAD_RETRY_AFTER_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const RETRY_DELAYS_MS = [30_000, 120_000];
const jobArgs = {
  squadId: v.id("fantasyBestGameweekSquads"),
  revision: v.number(),
};
const calculationArgs = { ...jobArgs, attempt: v.optional(v.number()) };

export function getBestSquadRecord(
  ctx: QueryCtx | MutationCtx,
  gameweekId: Id<"fantasyGameweeks">,
) {
  return ctx.db
    .query("fantasyBestGameweekSquads")
    .withIndex("by_gameweek", (q) => q.eq("gameweekId", gameweekId))
    .unique();
}

function getSeasonPlayers(
  ctx: QueryCtx | MutationCtx,
  seasonId: Id<"fantasySeasons">,
) {
  return ctx.db
    .query("fantasyPlayers")
    .withIndex("by_season", (q) => q.eq("seasonId", seasonId))
    .collect();
}

function marketPlayer(
  player: Doc<"fantasyPlayers">,
  clubId: Id<"fantasyClubs">,
  price = player.price,
): MarketPlayer {
  return {
    id: player._id,
    clubId,
    position: player.position === "goalkeeper" ? "goalkeeper" : "universal",
    price,
  };
}

export async function captureGameweekMarket(
  ctx: MutationCtx,
  season: Doc<"fantasySeasons">,
  gameweek: Doc<"fantasyGameweeks">,
  now: number,
) {
  if (gameweek.status !== "open" && gameweek.status !== "upcoming") return;
  const saved = await getBestSquadRecord(ctx, gameweek._id);
  if (saved) return;
  const cutoff = Math.min(now, gameweek.deadlineAt ?? now);
  const players = await getSeasonPlayers(ctx, season._id);
  // When the deadline was processed late, market changes can make the current roster historical guesswork.
  if (players.some((player) => player.updatedAt > cutoff)) return;
  await ctx.db.insert("fantasyBestGameweekSquads", {
    seasonId: season._id,
    gameweekId: gameweek._id,
    market: {
      budget: season.budget,
      players: players.flatMap((player) =>
        player.clubId && player.status !== "left"
          ? [marketPlayer(player, player.clubId)]
          : [],
      ),
    },
    revision: 0,
  });
}

export async function scheduleBestGameweekSquad(
  ctx: MutationCtx,
  gameweek: Doc<"fantasyGameweeks">,
  now: number,
  options: { recalculate?: boolean; notify?: boolean } = {},
) {
  if (gameweek.status !== "completed") return;
  const saved = await getBestSquadRecord(ctx, gameweek._id);
  if (
    !options.recalculate &&
    saved &&
    (saved.result !== undefined ||
      (!saved.failed &&
        saved.requestedAt !== undefined &&
        saved.requestedAt + BEST_SQUAD_RETRY_AFTER_MS > now))
  )
    return;

  const revision = (saved?.revision ?? 0) + 1;
  const notifyAt =
    saved?.notifyAt ?? (options.notify ? now + DAY_MS : undefined);
  const squadId =
    saved?._id ??
    (await ctx.db.insert("fantasyBestGameweekSquads", {
      seasonId: gameweek.seasonId,
      gameweekId: gameweek._id,
      revision,
      requestedAt: now,
      notifyAt,
    }));
  if (saved) {
    await ctx.db.patch(squadId, {
      revision,
      notifyAt,
      requestedAt: now,
      failed: undefined,
      result: undefined,
    });
  }
  await ctx.scheduler.runAfter(0, internal.teamOfGameweek.calculate, {
    squadId,
    revision,
  });
}

async function reconstructMarket(
  ctx: QueryCtx,
  gameweek: Doc<"fantasyGameweeks">,
  players: Doc<"fantasyPlayers">[],
  stats: Doc<"fantasyPlayerGameweekStats">[],
) {
  const cutoff = gameweek.deadlineAt ?? gameweek.startsAt;
  if (cutoff === undefined) return [];

  const [prices, fixtures] = await Promise.all([
    ctx.db
      .query("fantasyPlayerPriceHistory")
      .withIndex("by_season", (q) => q.eq("seasonId", gameweek.seasonId))
      .collect(),
    ctx.db
      .query("fantasyFixtures")
      .withIndex("by_gameweek", (q) => q.eq("gameweekId", gameweek._id))
      .collect(),
  ]);
  const afterDeadline = new Map<Id<"fantasyPlayers">, number>();
  const atDeadline = new Map<Id<"fantasyPlayers">, number>();
  prices.sort(
    (a, b) => a.createdAt - b.createdAt || a._creationTime - b._creationTime,
  );
  for (const price of prices) {
    if (price.createdAt <= cutoff)
      atDeadline.set(price.playerId, price.newPrice);
    else if (!afterDeadline.has(price.playerId))
      afterDeadline.set(price.playerId, price.oldPrice);
  }

  const playedClub = new Map<Id<"fantasyPlayers">, Id<"fantasyClubs">>();
  const completed = fixtures
    .filter((fixture) => fixture.status === "completed")
    .sort((a, b) => a.scheduledAt - b.scheduledAt);
  const teamsheets = await Promise.all(
    completed.map(async (fixture) => ({
      fixture,
      lineups: await ctx.db
        .query("fantasyFixtureLineups")
        .withIndex("by_fixture", (q) => q.eq("fixtureId", fixture._id))
        .collect(),
      events: await ctx.db
        .query("fantasyFixtureEvents")
        .withIndex("by_fixture", (q) => q.eq("fixtureId", fixture._id))
        .collect(),
    })),
  );
  for (const { fixture, lineups, events } of teamsheets) {
    for (const item of [...lineups, ...events]) {
      const clubId =
        item.clubId ??
        (item.side === "home" ? fixture.homeClubId : fixture.awayClubId);
      if (item.playerId && clubId && !playedClub.has(item.playerId))
        playedClub.set(item.playerId, clubId);
    }
  }
  for (const stat of stats) {
    if (stat.clubId && !playedClub.has(stat.playerId))
      playedClub.set(stat.playerId, stat.clubId);
  }

  return players.flatMap((player) => {
    const clubId =
      playedClub.get(player._id) ??
      (player.status === "left" ? undefined : player.clubId);
    const price =
      afterDeadline.get(player._id) ??
      atDeadline.get(player._id) ??
      player.price;
    return clubId && player.createdAt <= cutoff && price > 0
      ? [marketPlayer(player, clubId, price)]
      : [];
  });
}

async function getPendingJob(
  ctx: QueryCtx | MutationCtx,
  args: { squadId: Id<"fantasyBestGameweekSquads">; revision: number },
) {
  const saved = await ctx.db.get(args.squadId);
  if (!saved || saved.revision !== args.revision || saved.result !== undefined)
    return null;
  const gameweek = await ctx.db.get(saved.gameweekId);
  return gameweek?.status === "completed" ? { saved, gameweek } : null;
}

export const calculationInput = internalQuery({
  args: jobArgs,
  handler: async (ctx, args) => {
    const job = await getPendingJob(ctx, args);
    if (!job) return null;
    const { saved, gameweek } = job;
    const [season, players, stats] = await Promise.all([
      ctx.db.get(saved.seasonId),
      getSeasonPlayers(ctx, saved.seasonId),
      ctx.db
        .query("fantasyPlayerGameweekStats")
        .withIndex("by_gameweek", (q) => q.eq("gameweekId", gameweek._id))
        .collect(),
    ]);
    if (
      !season ||
      season.squadSize !== FANTASY_SQUAD_SIZE ||
      season.startingSlots !== FANTASY_STARTING_SLOTS ||
      !stats.length
    ) {
      return {
        candidates: [],
        estimated: !saved.market,
        budget: season?.budget ?? 0,
      };
    }

    const market =
      saved.market?.players ??
      (await reconstructMarket(ctx, gameweek, players, stats));
    const playersById = new Map(players.map((player) => [player._id, player]));
    const statsById = new Map(stats.map((stat) => [stat.playerId, stat]));
    return {
      budget: saved.market?.budget ?? season.budget,
      estimated: !saved.market,
      candidates: market.flatMap((entry) => {
        const player = playersById.get(entry.id);
        if (!player) return [];
        const stat = statsById.get(entry.id);
        return [
          {
            ...entry,
            displayName: player.displayName,
            firstName: player.firstName ?? null,
            lastName: player.lastName,
            points: stat?.points ?? 0,
            appeared: (stat?.appearances ?? (stat?.minutes ? 1 : 0)) > 0,
          },
        ];
      }),
    };
  },
});

export const publish = internalMutation({
  args: {
    ...calculationArgs,
    result: v.optional(v.union(bestGameweekSquadValidator, v.null())),
  },
  handler: async (ctx, args) => {
    const job = await getPendingJob(ctx, args);
    if (!job) return null;
    const attempt = args.attempt ?? 0;
    const retryDelay = RETRY_DELAYS_MS[attempt];
    if (args.result === undefined && retryDelay !== undefined) {
      await ctx.scheduler.runAfter(
        retryDelay,
        internal.teamOfGameweek.calculate,
        {
          squadId: args.squadId,
          revision: args.revision,
          attempt: attempt + 1,
        },
      );
      return null;
    }
    await ctx.db.patch(job.saved._id, {
      failed: args.result === undefined,
      result: args.result,
    });
    if (args.result && job.saved.notifyAt !== undefined) {
      await ctx.scheduler.runAfter(
        Math.max(0, job.saved.notifyAt - Date.now()),
        internal.notifications.sendPushToAllUsersInternal,
        {
          bestSquadId: job.saved._id,
          gameweekId: job.gameweek._id,
          key: `team-of-gameweek:${job.gameweek._id}`,
          type: "team_of_gameweek",
          title: "Команда туру готова",
          body: "Перегляньте склад, який набрав би найбільше очок.",
        },
      );
    }
    return null;
  },
});

export const bestSquadPushSeason = internalQuery({
  args: {
    bestSquadId: v.id("fantasyBestGameweekSquads"),
    gameweekId: v.id("fantasyGameweeks"),
  },
  handler: async (ctx, args) => {
    const saved = await ctx.db.get(args.bestSquadId);
    if (!saved?.result || saved.gameweekId !== args.gameweekId) return null;
    const gameweek = await ctx.db.get(args.gameweekId);
    return gameweek?.status === "completed" ? saved.seasonId : null;
  },
});

export const calculate = internalAction({
  args: calculationArgs,
  handler: async (ctx, args): Promise<null> => {
    try {
      const input = await ctx.runQuery(
        internal.teamOfGameweek.calculationInput,
        { squadId: args.squadId, revision: args.revision },
      );
      if (!input) return null;
      const { candidates, budget, estimated } = input;
      const best =
        candidates.length >= FANTASY_SQUAD_SIZE
          ? findBestGameweekSquad(
              candidates,
              SLOTS,
              budget,
              FANTASY_MAX_PLAYERS_PER_CLUB,
            )
          : null;
      const byId = new Map(candidates.map((player) => [player.id, player]));
      const result: BestSquad | null = best && {
        budget,
        cost: best.cost,
        points: best.points,
        estimated,
        picks: best.picks.map((pick) => {
          const { clubId, displayName, firstName, lastName, position } =
            byId.get(pick.id)!;
          return {
            ...pick,
            clubId,
            displayName,
            firstName,
            lastName,
            position,
          };
        }),
      };
      await ctx.runMutation(internal.teamOfGameweek.publish, {
        ...args,
        result,
      });
    } catch (error) {
      await ctx.runMutation(internal.teamOfGameweek.publish, args);
      throw error;
    }
    return null;
  },
});
