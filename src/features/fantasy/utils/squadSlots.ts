import type { FantasyPlayerPosition } from "../../../../convex/validators";

export type SquadSlotDefinition = {
  isStarter: boolean;
  order: number;
  position: FantasyPlayerPosition;
  rosterSlot: number;
  squadRole: "starter" | "bench" | "reserve";
};

export const SQUAD_SLOT_DEFINITIONS: SquadSlotDefinition[] = [
  {
    isStarter: true,
    order: 1,
    position: "universal",
    rosterSlot: 1,
    squadRole: "starter",
  },
  {
    isStarter: true,
    order: 2,
    position: "universal",
    rosterSlot: 2,
    squadRole: "starter",
  },
  {
    isStarter: true,
    order: 3,
    position: "universal",
    rosterSlot: 3,
    squadRole: "starter",
  },
  {
    isStarter: true,
    order: 4,
    position: "universal",
    rosterSlot: 4,
    squadRole: "starter",
  },
  {
    isStarter: true,
    order: 1,
    position: "goalkeeper",
    rosterSlot: 5,
    squadRole: "starter",
  },
  {
    isStarter: false,
    order: 1,
    position: "universal",
    rosterSlot: 6,
    squadRole: "bench",
  },
  {
    isStarter: false,
    order: 2,
    position: "universal",
    rosterSlot: 7,
    squadRole: "bench",
  },
  {
    isStarter: false,
    order: 3,
    position: "universal",
    rosterSlot: 8,
    squadRole: "bench",
  },
  {
    isStarter: false,
    order: 4,
    position: "universal",
    rosterSlot: 9,
    squadRole: "bench",
  },
  {
    isStarter: false,
    order: 1,
    position: "goalkeeper",
    rosterSlot: 10,
    squadRole: "reserve",
  },
  {
    isStarter: false,
    order: 1,
    position: "universal",
    rosterSlot: 11,
    squadRole: "reserve",
  },
  {
    isStarter: false,
    order: 2,
    position: "universal",
    rosterSlot: 12,
    squadRole: "reserve",
  },
];
