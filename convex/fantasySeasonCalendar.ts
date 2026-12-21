// Imported calendars may include playoff placeholders or only the first leg.
const REGULAR_SEASON_GAMEWEEKS = new Map([
  ["ukrainian-extra-league-2026-27", 18],
  ["polish-futsal-ekstraklasa-2026-27", 30],
]);

export function getConfiguredRegularSeasonLength(seasonSlug?: string) {
  return seasonSlug ? REGULAR_SEASON_GAMEWEEKS.get(seasonSlug) : undefined;
}
