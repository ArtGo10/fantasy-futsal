import { v } from "convex/values";

export const fantasyChipValidator = v.union(
  v.literal("benchBoost"),
  v.literal("tripleCaptain"),
  v.literal("wildcard"),
  v.literal("freeHit"),
);

export const FANTASY_SEASON_STATUSES = [
  "draft",
  "setup",
  "active",
  "completed",
  "archived",
] as const;
export const FANTASY_GAMEWEEK_STATUSES = [
  "upcoming",
  "open",
  "locked",
  "live",
  "completed",
] as const;
export const FANTASY_FIXTURE_STATUSES = [
  "scheduled",
  "live",
  "completed",
  "postponed",
  "cancelled",
] as const;
export const FANTASY_PLAYER_POSITIONS = ["goalkeeper", "universal"] as const;
export const FANTASY_PLAYER_STORAGE_POSITIONS = [
  "goalkeeper",
  "fixo",
  "winger",
  "pivot",
  "universal",
] as const;
export const FANTASY_PLAYER_STATUSES = [
  "active",
  "doubtful",
  "unknown",
  "injured",
  "suspended",
  "unavailable",
  "left",
] as const;
export const FANTASY_SQUAD_ROLES = ["starter", "bench", "reserve"] as const;
export const FANTASY_FIXTURE_EVENT_TYPES = [
  "goal",
  "assist",
  "yellow_card",
  "second_yellow_red",
  "red_card",
  "own_goal",
  "penalty_missed",
  "penalty_saved",
] as const;
export const FANTASY_FIXTURE_SIDES = ["home", "away"] as const;

export type FantasySeasonStatus = (typeof FANTASY_SEASON_STATUSES)[number];
export type FantasyGameweekStatus = (typeof FANTASY_GAMEWEEK_STATUSES)[number];
export type FantasyFixtureStatus = (typeof FANTASY_FIXTURE_STATUSES)[number];
export type FantasyPlayerPosition = (typeof FANTASY_PLAYER_POSITIONS)[number];
export type FantasyPlayerStoragePosition =
  (typeof FANTASY_PLAYER_STORAGE_POSITIONS)[number];
export type FantasyPlayerStatus = (typeof FANTASY_PLAYER_STATUSES)[number];
export type FantasySquadRole = (typeof FANTASY_SQUAD_ROLES)[number];
export type FantasyFixtureEventType =
  (typeof FANTASY_FIXTURE_EVENT_TYPES)[number];
export type FantasyFixtureSide = (typeof FANTASY_FIXTURE_SIDES)[number];

export const fantasySeasonStatusValidator = v.union(
  v.literal("draft"),
  v.literal("setup"),
  v.literal("active"),
  v.literal("completed"),
  v.literal("archived"),
);
export const fantasyGameweekStatusValidator = v.union(
  v.literal("upcoming"),
  v.literal("open"),
  v.literal("locked"),
  v.literal("live"),
  v.literal("completed"),
);
export const fantasyFixtureStatusValidator = v.union(
  v.literal("scheduled"),
  v.literal("live"),
  v.literal("completed"),
  v.literal("postponed"),
  v.literal("cancelled"),
);
export const fantasyPlayerPositionValidator = v.union(
  v.literal("goalkeeper"),
  v.literal("universal"),
);
export const fantasySquadRoleValidator = v.union(
  v.literal("starter"),
  v.literal("bench"),
  v.literal("reserve"),
);

export const fantasySquadPickValidator = v.object({
  playerId: v.id("fantasyPlayers"),
  rosterSlot: v.number(),
  isStarter: v.boolean(),
  isCaptain: v.boolean(),
  isViceCaptain: v.boolean(),
});

export const gameweekMarketPlayerValidator = v.object({
  id: v.id("fantasyPlayers"),
  clubId: v.id("fantasyClubs"),
  position: fantasyPlayerPositionValidator,
  price: v.number(),
});

export const bestGameweekSquadValidator = v.object({
  budget: v.number(),
  cost: v.number(),
  points: v.number(),
  estimated: v.boolean(),
  picks: v.array(v.object({
    id: v.id("fantasyPlayers"),
    clubId: v.id("fantasyClubs"),
    displayName: v.string(),
    firstName: v.union(v.string(), v.null()),
    lastName: v.string(),
    position: fantasyPlayerPositionValidator,
    role: fantasySquadRoleValidator,
    price: v.number(),
    points: v.number(),
    isCaptain: v.boolean(),
    isViceCaptain: v.boolean(),
  })),
});
export const fantasyPlayerStoragePositionValidator = v.union(
  v.literal("goalkeeper"),
  v.literal("fixo"),
  v.literal("winger"),
  v.literal("pivot"),
  v.literal("universal"),
);
export const fantasyPlayerStatusValidator = v.union(
  v.literal("active"),
  v.literal("doubtful"),
  v.literal("unknown"),
  v.literal("injured"),
  v.literal("suspended"),
  v.literal("unavailable"),
  v.literal("left"),
);
export const fantasyPlayerStatusDetailsValidator = v.object({
  message: v.optional(v.string()),
  messageEn: v.optional(v.string()),
  messagePl: v.optional(v.string()),
  messageUk: v.optional(v.string()),
  updatedAt: v.optional(v.number()),
});
export const fantasyFixtureEventTypeValidator = v.union(
  v.literal("goal"),
  v.literal("assist"),
  v.literal("yellow_card"),
  v.literal("second_yellow_red"),
  v.literal("red_card"),
  v.literal("own_goal"),
  v.literal("penalty_missed"),
  v.literal("penalty_saved"),
);
export const fantasyFixtureSideValidator = v.union(
  v.literal("home"),
  v.literal("away"),
);
