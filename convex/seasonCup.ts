import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { getConfiguredRegularSeasonLength } from "./fantasySeasonCalendar";

type TeamId = Id<"fantasyTeams">;
type CupTeamScore = { points: number; participated: boolean };
type CupTieStats = { goals: number; goalsConceded: number };
type CupDecision =
  | "points"
  | "goals"
  | "goalsConceded"
  | "draw"
  | "bye"
  | "forfeit";
type CupGameweek = Doc<"fantasyGameweeks">;
const MATCHES_PER_PAGE = 24;

function shuffle<T>(values: T[], random: () => number) {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  return shuffled;
}

export function drawSeasonCup<T>(teams: T[], random = Math.random) {
  if (teams.length < 2) return { seeds: [], tieBreaks: [] };
  const rounds = Math.ceil(Math.log2(teams.length));
  const size = 2 ** rounds;
  const byes = size - teams.length;
  const entrants = shuffle(teams, random);
  // Give first-round passes to distinct teams before arranging the fixtures.
  const pairs: (T | null)[][] = entrants
    .slice(0, byes)
    .map((team) => [team, null]);
  for (let index = byes; index < entrants.length; index += 2) {
    pairs.push([entrants[index], entrants[index + 1]]);
  }
  return {
    seeds: shuffle(pairs, random).flat(),
    tieBreaks: Array.from({ length: size - 1 }, () => random() < 0.5),
  };
}

export function getSeasonCup(
  ctx: QueryCtx | MutationCtx,
  seasonId: Id<"fantasySeasons">,
) {
  return ctx.db
    .query("fantasySeasonCups")
    .withIndex("by_season", (q) => q.eq("seasonId", seasonId))
    .unique();
}

export async function maybeDrawSeasonCup(
  ctx: MutationCtx,
  season: Doc<"fantasySeasons">,
  startingWeek: CupGameweek,
  gameweeks: CupGameweek[],
  now: number,
  eligibleTeams: Set<TeamId>,
) {
  if (eligibleTeams.size < 2 || season.status !== "active") return;
  const rounds = Math.ceil(Math.log2(eligibleTeams.size));
  const regularSeasonLength = getConfiguredRegularSeasonLength(season.slug);
  if (
    regularSeasonLength !== undefined &&
    startingWeek.number !== regularSeasonLength - rounds + 1
  )
    return;
  const startingDeadline =
    startingWeek.deadlineAt ?? startingWeek.startsAt ?? now;
  const remaining = gameweeks
    .filter((week) => {
      if (week._id === startingWeek._id) return true;
      const deadline = week.deadlineAt ?? week.startsAt;
      return (
        week.number > startingWeek.number &&
        (regularSeasonLength === undefined ||
          week.number <= regularSeasonLength) &&
        (week.status === "upcoming" || week.status === "open") &&
        deadline !== undefined &&
        deadline > Math.max(startingDeadline, now)
      );
    })
    .sort((a, b) => a.number - b.number);
  if (remaining.length !== rounds) return;
  if (await getSeasonCup(ctx, season._id)) return;

  await ctx.db.insert("fantasySeasonCups", {
    seasonId: season._id,
    gameweekIds: remaining.map((week) => week._id),
    ...drawSeasonCup([...eligibleTeams]),
  });
}

function getCupWinner(
  home: TeamId | null,
  away: TeamId | null,
  scores: Map<TeamId, CupTeamScore>,
  stats: Map<TeamId, CupTieStats>,
  drawFavorsHome: boolean,
): { winnerId: TeamId | null; decision: CupDecision } {
  if (!home && !away) return { winnerId: null, decision: "forfeit" };
  if (!home || !away) return { winnerId: home ?? away, decision: "bye" };
  const homeScore = scores.get(home);
  const awayScore = scores.get(away);
  if (!homeScore?.participated)
    return {
      winnerId: awayScore?.participated ? away : null,
      decision: "forfeit",
    };
  if (!awayScore?.participated) return { winnerId: home, decision: "forfeit" };
  if (homeScore.points !== awayScore.points) {
    return {
      winnerId: homeScore.points > awayScore.points ? home : away,
      decision: "points",
    };
  }
  const homeStats = stats.get(home);
  const awayStats = stats.get(away);
  const goals = (homeStats?.goals ?? 0) - (awayStats?.goals ?? 0);
  if (goals) return { winnerId: goals > 0 ? home : away, decision: "goals" };
  const conceded =
    (homeStats?.goalsConceded ?? 0) - (awayStats?.goalsConceded ?? 0);
  if (conceded)
    return { winnerId: conceded < 0 ? home : away, decision: "goalsConceded" };
  return { winnerId: drawFavorsHome ? home : away, decision: "draw" };
}

async function getCupRoundScores(
  ctx: QueryCtx,
  gameweekId: Id<"fantasyGameweeks">,
) {
  const [scores, transfers] = await Promise.all([
    ctx.db
      .query("fantasyTeamGameweekScores")
      .withIndex("by_gameweek", (q) => q.eq("gameweekId", gameweekId))
      .collect(),
    ctx.db
      .query("fantasyTransfers")
      .withIndex("by_gameweek", (q) => q.eq("gameweekId", gameweekId))
      .collect(),
  ]);
  const deductions = new Map<TeamId, number>();
  for (const transfer of transfers) {
    deductions.set(
      transfer.fantasyTeamId,
      (deductions.get(transfer.fantasyTeamId) ?? 0) + transfer.penaltyPoints,
    );
  }
  return new Map(
    scores.map((score) => [
      score.fantasyTeamId,
      {
        participated: score.participated,
        points: Number(
          (score.points - (deductions.get(score.fantasyTeamId) ?? 0)).toFixed(
            2,
          ),
        ),
      },
    ]),
  );
}

async function getCupRoundTieStats(
  ctx: QueryCtx,
  gameweekId: Id<"fantasyGameweeks">,
  tiedTeams: Set<TeamId>,
) {
  const result = new Map<TeamId, CupTieStats>();
  if (!tiedTeams.size) return result;
  const [stats, picks] = await Promise.all([
    ctx.db
      .query("fantasyPlayerGameweekStats")
      .withIndex("by_gameweek", (q) => q.eq("gameweekId", gameweekId))
      .collect(),
    Promise.all(
      [...tiedTeams].map((teamId) =>
        ctx.db
          .query("fantasyGameweekSquadPicks")
          .withIndex("by_team_gameweek", (q) =>
            q.eq("fantasyTeamId", teamId).eq("gameweekId", gameweekId),
          )
          .collect(),
      ),
    ),
  ]);
  const statsByPlayer = new Map(stats.map((item) => [item.playerId, item]));
  for (const pick of picks.flat()) {
    if (pick.pointsMultiplier <= 0) continue;
    const stat = statsByPlayer.get(pick.playerId);
    if (!stat) continue;
    const team = result.get(pick.fantasyTeamId) ?? {
      goals: 0,
      goalsConceded: 0,
    };
    team.goals += stat.goals ?? 0;
    team.goalsConceded += stat.goalsConceded ?? 0;
    result.set(pick.fantasyTeamId, team);
  }
  return result;
}

export async function getSeasonCupView(
  ctx: QueryCtx,
  cup: Doc<"fantasySeasonCups">,
  round: number | undefined,
  page: number | undefined,
  viewerTeamId: TeamId | undefined,
) {
  const [gameweeks, teams] = await Promise.all([
    Promise.all(cup.gameweekIds.map((id) => ctx.db.get(id))),
    ctx.db
      .query("fantasyTeams")
      .withIndex("by_season", (q) => q.eq("seasonId", cup.seasonId))
      .collect(),
  ]);
  const teamsById = new Map(teams.map((team) => [team._id, team.name]));
  const toTeam = (id: TeamId | null) =>
    id ? { id, name: teamsById.get(id) ?? null } : null;
  const scoresByWeek = await Promise.all(
    gameweeks.map((week) =>
      week?.status === "live" || week?.status === "completed"
        ? getCupRoundScores(ctx, week._id)
        : new Map<TeamId, CupTeamScore>(),
    ),
  );
  const bracket = [];
  let seeds: (TeamId | null)[] = cup.seeds;
  let tieOffset = 0;
  let championId: TeamId | null = null;
  let currentRound = 0;
  for (const [index, week] of gameweeks.entries()) {
    const scores = scoresByWeek[index];
    const pairs = Array.from({ length: seeds.length / 2 }, (_, place) => ({
      home: seeds[place * 2],
      away: seeds[place * 2 + 1],
    }));
    const completed =
      !!pairs.length &&
      week?.status === "completed" &&
      seeds.every((id) => !id || !teamsById.has(id) || scores.has(id));
    const tiedTeams = new Set<TeamId>();
    if (completed) {
      for (const { home, away } of pairs) {
        if (!home || !away) continue;
        const left = scores.get(home);
        const right = scores.get(away);
        if (
          left?.participated &&
          right?.participated &&
          left.points === right.points
        ) {
          tiedTeams.add(home);
          tiedTeams.add(away);
        }
      }
    }
    const stats = week
      ? await getCupRoundTieStats(ctx, week._id, tiedTeams)
      : new Map<TeamId, CupTieStats>();
    const matches = pairs.map(({ home, away }, place) => {
      const decision = completed
        ? getCupWinner(
            home,
            away,
            scores,
            stats,
            cup.tieBreaks[tieOffset + place],
          )
        : Boolean(home) !== Boolean(away)
          ? { winnerId: home ?? away, decision: "bye" as const }
          : null;
      return {
        place,
        home: toTeam(home),
        away: toTeam(away),
        homePoints: home ? (scores.get(home)?.points ?? null) : null,
        awayPoints: away ? (scores.get(away)?.points ?? null) : null,
        winnerId: decision?.winnerId ?? null,
        decision: decision?.decision ?? null,
      };
    });
    const status = completed
      ? ("completed" as const)
      : !pairs.length
        ? ("waiting" as const)
        : week?.status === "live"
          ? ("live" as const)
          : ("scheduled" as const);
    bracket.push({
      index,
      gameweekNumber: week?.number ?? null,
      status,
      matches,
    });
    if (matches.length) currentRound = index;
    tieOffset += pairs.length;
    seeds = completed ? matches.map((match) => match.winnerId) : [];
    if (index === gameweeks.length - 1 && completed) championId = seeds[0];
  }

  const selected =
    round !== undefined && Number.isInteger(round)
      ? (bracket[round] ?? bracket[currentRound])
      : bracket[currentRound];
  const pageCount = Math.max(
    1,
    Math.ceil(selected.matches.length / MATCHES_PER_PAGE),
  );
  const myMatch = viewerTeamId
    ? (selected.matches.find(
        ({ home, away }) =>
          home?.id === viewerTeamId || away?.id === viewerTeamId,
      ) ?? null)
    : null;
  const firstPage = myMatch ? Math.floor(myMatch.place / MATCHES_PER_PAGE) : 0;
  const selectedPage =
    page !== undefined && Number.isInteger(page)
      ? Math.min(pageCount - 1, Math.max(0, page))
      : firstPage;
  return {
    rounds: bracket.map(({ index, gameweekNumber, status }) => ({
      index,
      gameweekNumber,
      status,
    })),
    entrantCount: cup.seeds.filter((id) => id !== null).length,
    champion: toTeam(championId),
    round: selected.index,
    page: selectedPage,
    pageCount,
    matches: selected.matches.slice(
      selectedPage * MATCHES_PER_PAGE,
      (selectedPage + 1) * MATCHES_PER_PAGE,
    ),
  };
}
