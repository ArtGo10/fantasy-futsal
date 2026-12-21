import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import {
  scoreFantasySquad,
  standardSquadRoleMultiplier,
  type SquadPlayerPoints,
} from "./fantasySquadScoring";

export function getChallengeEntry(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  gameweekId: Id<"fantasyGameweeks">,
) {
  return ctx.db
    .query("fantasyChallengeEntries")
    .withIndex("by_user_gameweek", (q) =>
      q.eq("userId", userId).eq("gameweekId", gameweekId),
    )
    .unique();
}

export function getChallengeStandings(
  ctx: QueryCtx | MutationCtx,
  gameweekId: Id<"fantasyGameweeks">,
) {
  return ctx.db
    .query("fantasyChallengeResults")
    .withIndex("by_gameweek_place", (q) => q.eq("gameweekId", gameweekId))
    .collect();
}

export function challengeEntryWasOnTime(
  entry: Pick<Doc<"fantasyChallengeEntries">, "updatedAt">,
  gameweek: Pick<Doc<"fantasyGameweeks">, "deadlineAt">,
) {
  return (
    gameweek.deadlineAt === undefined || entry.updatedAt < gameweek.deadlineAt
  );
}

export async function syncChallengeStandings(
  ctx: MutationCtx,
  gameweek: Doc<"fantasyGameweeks">,
  stats: ReadonlyMap<Id<"fantasyPlayers">, SquadPlayerPoints>,
) {
  const [entries, storedResults] = await Promise.all([
    ctx.db
      .query("fantasyChallengeEntries")
      .withIndex("by_gameweek", (q) => q.eq("gameweekId", gameweek._id))
      .collect(),
    getChallengeStandings(ctx, gameweek._id),
  ]);
  const resultsByEntry = new Map(
    storedResults.map((result) => [result.entryId, result]),
  );
  const orderedScores = entries
    .filter(
      (entry) => stats.size > 0 && challengeEntryWasOnTime(entry, gameweek),
    )
    .map((entry) => {
      const picks = entry.picks.map((pick) => ({
        ...pick,
        pointsMultiplier: standardSquadRoleMultiplier(pick.squadRole),
      }));
      return { entry, points: scoreFantasySquad(picks, stats).points };
    })
    .sort(
      (a, b) =>
        b.points - a.points ||
        a.entry.managerName.localeCompare(b.entry.managerName),
    );

  let place = 0;
  for (const [index, { entry, points }] of orderedScores.entries()) {
    if (points !== orderedScores[index - 1]?.points) place = index + 1;
    const saved = resultsByEntry.get(entry._id);
    resultsByEntry.delete(entry._id);
    if (!saved) {
      await ctx.db.insert("fantasyChallengeResults", {
        entryId: entry._id,
        seasonId: entry.seasonId,
        gameweekId: gameweek._id,
        userId: entry.userId,
        managerName: entry.managerName,
        points,
        place,
      });
    } else if (
      saved.points !== points ||
      saved.place !== place ||
      saved.managerName !== entry.managerName
    ) {
      await ctx.db.patch(saved._id, {
        points,
        place,
        managerName: entry.managerName,
      });
    }
  }
  for (const result of resultsByEntry.values()) await ctx.db.delete(result._id);
}
