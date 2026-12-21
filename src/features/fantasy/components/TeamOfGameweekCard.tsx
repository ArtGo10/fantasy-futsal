import type { Id } from "../../../../convex/_generated/dataModel";
import { useMutation } from "convex/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { LoadingBlock } from "../../../components/common/LoadingBlock";
import { useSafeQuery } from "../../../hooks/useSafeQuery";
import { useI18n } from "../../../i18n/I18nProvider";
import { api } from "../../../lib/convexApi";
import { styles } from "../../../styles";
import { spacing } from "../../../theme/tokens";
import type { FantasyGameweek } from "../screens/FixturesScreen";
import { localizeFantasyPlayer } from "../utils/localizedFantasyData";
import { useFantasySeasonTheme } from "../utils/seasonThemeContext";
import { formatFantasyPlayerListName } from "./FantasyPlayerListRow";
import { FilterSelectButton, FilterSelectMenu } from "./FilterSelect";
import { TeamKitAvatar } from "./TeamKitAvatar";

type Squad = Extract<
  typeof api.fantasy.bestGameweekSquad._returnType,
  { status: "ready" }
>["squad"];

type SquadClub = { id: string; name: string; shortName: string | null };
type SquadRole = Squad["picks"][number]["role"];

export function TeamOfGameweekCard({
  clubs,
  gameweeks,
  initialGameweekId,
  seasonSlug,
}: {
  clubs: SquadClub[];
  gameweeks: FantasyGameweek[];
  initialGameweekId?: string;
  seasonSlug: string;
}) {
  const { language, t } = useI18n();
  const theme = useFantasySeasonTheme();
  const [weekId, setWeekId] = useState(initialGameweekId);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [reserveOpen, setReserveOpen] = useState(false);
  const [failedGameweekId, setFailedGameweekId] = useState<string>();
  const [requestPending, setRequestPending] = useState(false);
  const [expiredAttempt, setExpiredAttempt] = useState<number>();
  const completed = useMemo(
    () =>
      gameweeks
        .filter((week) => week.status === "completed")
        .sort((a, b) => b.number - a.number),
    [gameweeks],
  );
  const week = completed.find(({ id }) => id === weekId) ?? completed[0];
  const args = useMemo(
    () =>
      week
        ? { seasonSlug, gameweekId: week.id as Id<"fantasyGameweeks"> }
        : null,
    [seasonSlug, week],
  );
  const view = useSafeQuery(api.fantasy.bestGameweekSquad, args ?? "skip", {
    fallback: { status: "failed" },
  });
  const request = useMutation(api.fantasy.requestBestGameweekSquad);
  const requestSquad = useCallback(async () => {
    if (!args) return;
    setFailedGameweekId(undefined);
    setRequestPending(true);
    try {
      await request(args);
    } catch {
      setFailedGameweekId(args.gameweekId);
    } finally {
      setRequestPending(false);
    }
  }, [args, request]);
  useEffect(() => {
    if (view?.status === "new") void requestSquad();
  }, [requestSquad, view?.status]);
  const retryAt = view?.status === "pending" ? view.retryAt : null;
  useEffect(() => {
    if (retryAt === null) return;
    const timer = setTimeout(
      () => setExpiredAttempt(retryAt),
      Math.max(0, retryAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [retryAt]);

  const clubsById = useMemo(
    () => new Map(clubs.map((club) => [club.id, club])),
    [clubs],
  );
  const formatNumber = new Intl.NumberFormat(language, {
    maximumFractionDigits: 2,
  });
  const squad = view?.status === "ready" ? view.squad : null;
  const failed =
    view?.status === "failed" ||
    failedGameweekId === week?.id ||
    retryAt === expiredAttempt;

  function renderGroup(role: SquadRole) {
    return (
      <View
        style={[
          styles.seasonStatsListCard,
          role !== "reserve" && cardStyles.group,
        ]}
      >
        <Text style={styles.seasonStatsSectionLabel}>
          {t(`team.role.${role}`)}
        </Text>
        {squad?.picks
          .filter((pick) => pick.role === role)
          .map((pick) => {
            const club = clubsById.get(pick.clubId);
            const player = localizeFantasyPlayer(pick, language, clubsById);
            const leadership = pick.isCaptain
              ? "captain"
              : pick.isViceCaptain
                ? "viceCaptain"
                : null;
            return (
              <View key={pick.id} style={styles.seasonStatsRow}>
                <TeamKitAvatar
                  clubName={club?.name}
                  displayName={player.displayName}
                  position={pick.position}
                  size="sm"
                />
                <View style={styles.seasonStatsPlayerMain}>
                  <Text numberOfLines={1} style={styles.seasonStatsPlayerName}>
                    {formatFantasyPlayerListName(player)}
                    {leadership && (
                      <Text
                        accessibilityLabel={t(`playerDetails.${leadership}`)}
                        style={{ color: theme.primaryColor }}
                      >
                        {`  ${t(`team.leadership.${leadership}Short`)}`}
                      </Text>
                    )}
                  </Text>
                  <Text numberOfLines={1} style={styles.seasonStatsPlayerClub}>
                    {club?.shortName ?? club?.name ?? t("players.noClub")} ·{" "}
                    {formatNumber.format(pick.price)}M
                  </Text>
                </View>
                <Text
                  style={[
                    styles.seasonStatsPoints,
                    { color: theme.primaryColor },
                  ]}
                >
                  {formatNumber.format(pick.points)}
                </Text>
              </View>
            );
          })}
      </View>
    );
  }

  return (
    <View style={styles.panel}>
      <View style={cardStyles.header}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>
          {t("season.bestSquad.title")}
        </Text>
        {week && (
          <FilterSelectButton
            accessibilityLabel={t("season.bestSquad.selectWeek")}
            expanded={pickerOpen}
            label={week.name}
            onPress={() => setPickerOpen((open) => !open)}
          />
        )}
      </View>
      {pickerOpen && week && (
        <FilterSelectMenu
          accessibilityLabel={t("season.bestSquad.selectWeek")}
          maxHeight={280}
          onClose={() => setPickerOpen(false)}
          onValueChange={(id) => {
            setWeekId(id);
            setPickerOpen(false);
            setReserveOpen(false);
          }}
          options={completed.map(({ id, name }) => ({
            label: name,
            value: id,
          }))}
          value={week.id}
        />
      )}
      {!week ? (
        <Text style={styles.mutedText}>{t("season.bestSquad.empty")}</Text>
      ) : squad ? (
        <>
          <View style={cardStyles.metrics}>
            <View>
              <Text style={styles.mutedText}>
                {t("season.bestSquad.points")}
              </Text>
              <Text
                style={[styles.sectionTitle, { color: theme.primaryColor }]}
              >
                {formatNumber.format(squad.points)}
              </Text>
            </View>
            <View>
              <Text style={styles.mutedText}>
                {t("team.dashboard.budgetLabel")}
              </Text>
              <Text style={styles.sectionTitle}>
                {formatNumber.format(squad.cost)} /{" "}
                {formatNumber.format(squad.budget)}M
              </Text>
            </View>
          </View>
          {squad.estimated && (
            <Text style={styles.mutedText}>
              {t("season.bestSquad.estimated")}
            </Text>
          )}
          <View style={cardStyles.activeGroups}>
            {renderGroup("starter")}
            {renderGroup("bench")}
          </View>
          <FilterSelectButton
            accessibilityLabel={t("team.role.reserve")}
            expanded={reserveOpen}
            label={t("team.role.reserve")}
            onPress={() => setReserveOpen((open) => !open)}
          />
          {reserveOpen && renderGroup("reserve")}
        </>
      ) : view?.status === "unavailable" ? (
        <Text style={styles.mutedText}>
          {t("season.bestSquad.unavailable")}
        </Text>
      ) : failed && !requestPending ? (
        <>
          <Text style={styles.mutedText}>{t("season.bestSquad.failed")}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void requestSquad()}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>
              {t("season.bestSquad.retry")}
            </Text>
          </Pressable>
        </>
      ) : (
        <>
          <LoadingBlock />
          <Text style={styles.mutedText}>
            {t("season.bestSquad.calculating")}
          </Text>
        </>
      )}
    </View>
  );
}

const cardStyles = StyleSheet.create({
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xl },
  activeGroups: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  group: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 240,
    width: undefined,
    maxWidth: "100%",
  },
});
