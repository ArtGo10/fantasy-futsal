import { useQuery_experimental as useQuery } from "convex/react";
import { ChevronLeft, ChevronRight, Trophy } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { LoadingBlock } from "../../../components/common/LoadingBlock";
import { useI18n } from "../../../i18n/I18nProvider";
import { api } from "../../../lib/convexApi";
import { styles } from "../../../styles";
import { colors, radii, spacing } from "../../../theme/tokens";
import { useFantasySeasonTheme } from "../utils/seasonThemeContext";
import { FilterSelectButton, FilterSelectMenu } from "./FilterSelect";

type Cup = NonNullable<typeof api.fantasy.seasonCup._returnType>;
type CupMatch = Cup["matches"][number];

export function SeasonCupPanel({
  seasonSlug,
  canQuery,
  viewerTeamId,
}: {
  seasonSlug?: string | null;
  canQuery: boolean;
  viewerTeamId?: string | null;
}) {
  const { language, t } = useI18n();
  const theme = useFantasySeasonTheme();
  const [round, setRound] = useState<number>();
  const [page, setPage] = useState<number>();
  const [pickerOpen, setPickerOpen] = useState(false);
  const query = useQuery({
    query: api.fantasy.seasonCup,
    args: seasonSlug && canQuery ? { seasonSlug, round, page } : "skip",
  });
  const cup = query.status === "success" ? query.data : undefined;
  if (!cup) {
    return (
      <View style={styles.panel}>
        {query.status === "pending" && canQuery ? (
          <LoadingBlock />
        ) : (
          <Text style={styles.mutedText}>
            {t(
              query.status === "error" || !canQuery
                ? "league.cup.loadFailed"
                : "league.cup.waiting",
            )}
          </Text>
        )}
      </View>
    );
  }

  const formatter = new Intl.NumberFormat(language, {
    maximumFractionDigits: 2,
  });
  const options = cup.rounds.map(({ index, gameweekNumber }) => {
    const name =
      index === cup.rounds.length - 1
        ? t("league.cup.final")
        : t("league.cup.round").replace("{number}", String(index + 1));
    const week =
      gameweekNumber === null
        ? null
        : t("team.dashboard.gameweekLabel").replace(
            "{number}",
            String(gameweekNumber),
          );
    return { value: String(index), label: week ? `${name} · ${week}` : name };
  });

  function renderTeam(
    team: CupMatch["home"],
    points: number | null,
    winner: boolean,
  ) {
    if (!team) return null;
    const emphasis = winner ? { color: theme.primaryColor } : null;
    return (
      <View style={cupStyles.team}>
        <Text
          style={[styles.seasonStatsPlayerName, cupStyles.teamName, emphasis]}
          numberOfLines={2}
        >
          {team.name ?? t("league.cup.withdrawn")}
        </Text>
        {points !== null && (
          <Text style={[styles.seasonStatsPoints, emphasis]}>
            {formatter.format(points)}
          </Text>
        )}
      </View>
    );
  }

  return (
    <View style={styles.panel}>
      {cup.champion && (
        <View
          style={[cupStyles.champion, { backgroundColor: theme.softColor }]}
        >
          <Trophy size={22} color={theme.primaryColor} />
          <View style={cupStyles.teamName}>
            <Text style={styles.mutedText}>{t("league.cup.champion")}</Text>
            <Text style={styles.sectionTitle}>
              {cup.champion.name ?? t("league.cup.withdrawn")}
            </Text>
          </View>
        </View>
      )}
      <View style={cupStyles.toolbar}>
        <Text style={styles.mutedText}>
          {t("league.cup.entries").replace(
            "{count}",
            formatter.format(cup.entrantCount),
          )}
        </Text>
        <FilterSelectButton
          accessibilityLabel={t("league.cup.selectRound")}
          expanded={pickerOpen}
          label={options[cup.round].label}
          onPress={() => setPickerOpen((open) => !open)}
        />
      </View>
      {pickerOpen && (
        <FilterSelectMenu
          accessibilityLabel={t("league.cup.selectRound")}
          maxHeight={280}
          onClose={() => setPickerOpen(false)}
          onValueChange={(value) => {
            setRound(Number(value));
            setPage(undefined);
            setPickerOpen(false);
          }}
          options={options}
          value={String(cup.round)}
        />
      )}
      {cup.matches.length === 0 && (
        <Text style={styles.mutedText}>{t("league.cup.awaiting")}</Text>
      )}
      {cup.matches.length > 0 && (
        <Text style={styles.mutedText}>{t("league.cup.scoring")}</Text>
      )}
      <View style={cupStyles.matches}>
        {cup.matches.map((match) => {
          const mine =
            viewerTeamId != null &&
            (match.home?.id === viewerTeamId ||
              match.away?.id === viewerTeamId);
          const decision = match.decision;
          return (
            <View
              key={match.place}
              style={[
                cupStyles.match,
                mine && {
                  borderColor: theme.primaryColor,
                  backgroundColor: theme.softColor,
                },
              ]}
            >
              {renderTeam(
                match.home,
                match.homePoints,
                match.home != null && match.home.id === match.winnerId,
              )}
              {renderTeam(
                match.away,
                match.awayPoints,
                match.away != null && match.away.id === match.winnerId,
              )}
              {decision && decision !== "points" && (
                <Text style={styles.mutedText}>
                  {t(`league.cup.${decision}`)}
                </Text>
              )}
            </View>
          );
        })}
      </View>
      {cup.pageCount > 1 && (
        <View style={cupStyles.pagination}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("league.cup.previousPage")}
            disabled={cup.page === 0}
            onPress={() => setPage(cup.page - 1)}
            style={styles.teamWorkspaceBackButton}
          >
            <ChevronLeft
              size={22}
              color={cup.page === 0 ? colors.text.muted : theme.primaryColor}
            />
          </Pressable>
          <Text style={styles.mutedText}>
            {cup.page + 1} / {cup.pageCount}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("league.cup.nextPage")}
            disabled={cup.page === cup.pageCount - 1}
            onPress={() => setPage(cup.page + 1)}
            style={styles.teamWorkspaceBackButton}
          >
            <ChevronRight
              size={22}
              color={
                cup.page === cup.pageCount - 1
                  ? colors.text.muted
                  : theme.primaryColor
              }
            />
          </Pressable>
        </View>
      )}
    </View>
  );
}

const cupStyles = StyleSheet.create({
  champion: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  matches: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "stretch",
    gap: spacing.sm,
  },
  match: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 280,
    padding: spacing.md,
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border.default,
    borderRadius: radii.md,
  },
  team: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  teamName: { flex: 1, minWidth: 0 },
  pagination: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
});
