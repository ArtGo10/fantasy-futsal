import type { FantasyPlayerPosition, FantasySquadRole } from "./validators";

export type GameweekSquadCandidate<Id extends string = string> = {
  id: Id;
  clubId: string;
  position: FantasyPlayerPosition;
  price: number;
  points: number;
  appeared: boolean;
};

export type GameweekScoringSlot = {
  role: FantasySquadRole;
  position: FantasyPlayerPosition;
  count: number;
  multiplier: number;
};

type Pick<Id extends string> = {
  player: GameweekSquadCandidate<Id>;
  slot: GameweekScoringSlot;
  isCaptain: boolean;
};

type Selection<Id extends string> =
  | Pick<Id>
  | { left: Selection<Id>; right: Selection<Id> };

type Plan<Id extends string> = {
  score: number;
  selection: Selection<Id> | null;
};

// For each combination of slots and captain status, keep the best plan at each price.
type Plans<Id extends string> = Map<number, Map<number, Plan<Id>>>;
const HAS_SCORING_CAPTAIN = 3;
const CAPTAIN_STATE_COUNT = 4;

function savePlan<Id extends string>(
  plans: Plans<Id>,
  state: number,
  cost: number,
  score: number,
  select: () => Selection<Id> | null,
) {
  let prices = plans.get(state);
  if (!prices) plans.set(state, (prices = new Map()));
  const saved = prices.get(cost);
  if (!saved || score > saved.score)
    prices.set(cost, { score, selection: select() });
}

function prunePlans<Id extends string>(plans: Plans<Id>) {
  for (const prices of plans.values()) {
    let bestScore = -Infinity;
    for (const [price, plan] of [...prices].sort(([a], [b]) => a - b)) {
      if (plan.score <= bestScore) prices.delete(price);
      else bestScore = plan.score;
    }
  }
  return plans;
}

function join<Id extends string>(
  left: Selection<Id> | null,
  right: Selection<Id> | null,
) {
  return left && right ? { left, right } : (left ?? right);
}

export function findBestGameweekSquad<Id extends string>(
  players: GameweekSquadCandidate<Id>[],
  slots: GameweekScoringSlot[],
  budget: number,
  maxPlayersPerClub: number,
) {
  // Prices have one decimal place in the market. Half-cent units retain bench points.
  const budgetUnits = Math.round(budget * 10);
  let slotStateCount = 1;
  const slotSteps = slots.map(({ count }) => {
    const step = slotStateCount;
    slotStateCount *= count + 1;
    return step;
  });
  const counts = Array.from({ length: slotStateCount }, (_, state) =>
    slots.map(({ count }, i) => Math.floor(state / slotSteps[i]) % (count + 1)),
  );
  const stateSlotTotals = counts.map((roles) =>
    roles.reduce((a, b) => a + b, 0),
  );
  const canCombineSlots = counts.map((left) =>
    counts.map((right) =>
      left.every((count, i) => count + right[i] <= slots[i].count),
    ),
  );
  const clubs = new Map<string, GameweekSquadCandidate<Id>[]>();
  for (const player of [...players].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  )) {
    const club = clubs.get(player.clubId);
    if (club) club.push(player);
    else clubs.set(player.clubId, [player]);
  }

  const empty = (): Plans<Id> =>
    new Map([[0, new Map([[0, { score: 0, selection: null }]])]]);
  let squadPlans = empty();
  for (const club of clubs.values()) {
    let clubPlans = empty();
    for (const player of club) {
      const next = new Map(
        [...clubPlans].map(([state, prices]) => [state, new Map(prices)]),
      );
      for (const [state, prices] of clubPlans) {
        const roleState = Math.floor(state / CAPTAIN_STATE_COUNT);
        if (stateSlotTotals[roleState] >= maxPlayersPerClub) continue;
        const captain = state % CAPTAIN_STATE_COUNT;
        for (const [i, slot] of slots.entries()) {
          if (
            slot.position !== player.position ||
            counts[roleState][i] >= slot.count
          )
            continue;
          const nextRole = (roleState + slotSteps[i]) * CAPTAIN_STATE_COUNT;
          const active = slot.role !== "reserve";
          const misses =
            active && !player.appeared && captain !== HAS_SCORING_CAPTAIN
              ? Math.min(2, captain + 1)
              : captain;
          const points = active
            ? Math.round(player.points * 100) * (slot.multiplier * 2)
            : 0;
          for (const [cost, plan] of prices) {
            const nextCost = cost + Math.round(player.price * 10);
            if (nextCost > budgetUnits) continue;
            savePlan(
              next,
              nextRole + misses,
              nextCost,
              plan.score + points,
              () => join(plan.selection, { player, slot, isCaptain: false }),
            );
            if (active && player.appeared && captain !== HAS_SCORING_CAPTAIN) {
              savePlan(
                next,
                nextRole + HAS_SCORING_CAPTAIN,
                nextCost,
                plan.score + points * 2,
                () => join(plan.selection, { player, slot, isCaptain: true }),
              );
            }
          }
        }
      }
      clubPlans = prunePlans(next);
    }

    const next: Plans<Id> = new Map();
    for (const [state, prices] of squadPlans) {
      const roles = Math.floor(state / CAPTAIN_STATE_COUNT);
      const captain = state % CAPTAIN_STATE_COUNT;
      for (const [clubState, clubPrices] of clubPlans) {
        const clubRoles = Math.floor(clubState / CAPTAIN_STATE_COUNT);
        const clubCaptain = clubState % CAPTAIN_STATE_COUNT;
        if (!canCombineSlots[roles][clubRoles]) continue;
        if (
          captain === HAS_SCORING_CAPTAIN &&
          clubCaptain === HAS_SCORING_CAPTAIN
        )
          continue;
        const combinedCaptain =
          captain === HAS_SCORING_CAPTAIN || clubCaptain === HAS_SCORING_CAPTAIN
            ? HAS_SCORING_CAPTAIN
            : Math.min(2, captain + clubCaptain);
        const combinedState =
          (roles + clubRoles) * CAPTAIN_STATE_COUNT + combinedCaptain;
        for (const [cost, plan] of prices) {
          for (const [clubCost, clubPlan] of clubPrices) {
            if (cost + clubCost > budgetUnits) continue;
            savePlan(
              next,
              combinedState,
              cost + clubCost,
              plan.score + clubPlan.score,
              () => join(plan.selection, clubPlan.selection),
            );
          }
        }
      }
    }
    squadPlans = prunePlans(next);
  }

  // The captain bonus can be zero even with negative scores, if both leaders missed the round.
  // At equal points, the cheapest full squad also has the cheapest legal
  // reserves for its selected active players.
  let best: { cost: number; plan: Plan<Id> } | null = null;
  const fullSquad = (slotStateCount - 1) * CAPTAIN_STATE_COUNT;
  for (const captain of [HAS_SCORING_CAPTAIN, 2]) {
    for (const [cost, plan] of squadPlans.get(fullSquad + captain) ?? []) {
      if (
        !best ||
        plan.score > best.plan.score ||
        (plan.score === best.plan.score && cost < best.cost)
      ) {
        best = { cost, plan };
      }
    }
  }
  if (!best?.plan.selection) return null;

  const picks: Pick<Id>[] = [];
  function collect(selection: Selection<Id>) {
    if ("player" in selection) picks.push(selection);
    else {
      collect(selection.left);
      collect(selection.right);
    }
  }
  collect(best.plan.selection);
  picks.sort(
    (a, b) =>
      slots.indexOf(a.slot) - slots.indexOf(b.slot) ||
      b.player.points - a.player.points,
  );
  const active = picks.filter(({ slot }) => slot.role !== "reserve");
  const captain =
    active.find((pick) => pick.isCaptain) ??
    active.find(({ player }) => !player.appeared)!;
  const viceCaptain = active.find(
    (pick) => pick !== captain && (captain.isCaptain || !pick.player.appeared),
  );

  return {
    cost: best.cost / 10,
    points: Number((best.plan.score / 200).toFixed(2)),
    picks: picks.map(({ player, slot, isCaptain }) => ({
      id: player.id,
      role: slot.role,
      price: player.price,
      points:
        slot.role === "reserve"
          ? 0
          : player.points * slot.multiplier * (isCaptain ? 2 : 1),
      isCaptain: captain.player.id === player.id,
      isViceCaptain: viceCaptain?.player.id === player.id,
    })),
  };
}
