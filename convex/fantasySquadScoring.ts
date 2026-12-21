export type SquadPlayerPoints = { points: number; appearances: number };

export function standardSquadRoleMultiplier(
  role: "starter" | "bench" | "reserve",
) {
  return role === "starter" ? 1 : role === "bench" ? 0.5 : 0;
}

type ScoringPick<PlayerId> = {
  playerId: PlayerId;
  isCaptain: boolean;
  isViceCaptain: boolean;
  pointsMultiplier: number;
  captainBonusMultiplier?: number;
};

export function scoreFantasySquad<PlayerId>(
  picks: ScoringPick<PlayerId>[],
  stats: ReadonlyMap<PlayerId, SquadPlayerPoints>,
) {
  const contribution = (pick: ScoringPick<PlayerId>) =>
    (stats.get(pick.playerId)?.points ?? 0) * pick.pointsMultiplier;
  const basePoints = Number(
    picks.reduce((total, pick) => total + contribution(pick), 0).toFixed(2),
  );
  const captain = picks.find((pick) => pick.isCaptain);
  const viceCaptain = picks.find((pick) => pick.isViceCaptain);
  const bonusPick = [captain, viceCaptain].find(
    (pick) => pick && (stats.get(pick.playerId)?.appearances ?? 0) > 0,
  );
  const captainBonusPoints = bonusPick
    ? Number(
        (
          contribution(bonusPick) * (bonusPick.captainBonusMultiplier ?? 1)
        ).toFixed(2),
      )
    : 0;
  return {
    basePoints,
    captainBonusPoints,
    points: Number((basePoints + captainBonusPoints).toFixed(2)),
  };
}
