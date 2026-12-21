import { useQuery_experimental as useQuery } from "convex/react";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { Id } from "../../../../convex/_generated/dataModel";
import { LoadingBlock } from "../../../components/common/LoadingBlock";
import { useI18n } from "../../../i18n/I18nProvider";
import { api } from "../../../lib/convexApi";
import { styles } from "../../../styles";
import { spacing } from "../../../theme/tokens";
import { formatParticipantName } from "../../../utils/names";
import { useFantasySeasonTheme } from "../utils/seasonThemeContext";
import {
  ChallengeSquadEditor,
  type ChallengeClub,
  type ChallengeMarketPlayer,
} from "./ChallengeSquadEditor";
import { FilterSelectButton, FilterSelectMenu } from "./FilterSelect";

const STANDINGS_PAGE_SIZE = 25;

export function ChallengePanel({
  canQuery,
  clubs,
  market,
  seasonSlug,
}: {
  canQuery: boolean;
  clubs: ChallengeClub[] | undefined;
  market: ChallengeMarketPlayer[] | undefined;
  seasonSlug?: string | null;
}) {
  const { language, t } = useI18n();
  const theme = useFantasySeasonTheme();
  const [selectedId, setSelectedId] = useState<Id<"fantasyGameweeks">>();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [limit, setLimit] = useState(STANDINGS_PAGE_SIZE);
  const query = useQuery({
    query: api.fantasy.gameweekChallenge,
    args:
      canQuery && seasonSlug ? { seasonSlug, gameweekId: selectedId } : "skip",
  });
  const challenge = query.status === "success" ? query.data : null;
  if (!challenge || !seasonSlug) {
    return (
      <View style={styles.panel}>
        {query.status === "pending" && canQuery && seasonSlug ? (
          <LoadingBlock />
        ) : (
          <Text style={styles.mutedText}>
            {t("league.challenge.loadFailed")}
          </Text>
        )}
      </View>
    );
  }

  const { selected, entry, standings } = challenge;
  if (!selected) {
    return (
      <View style={styles.panel}>
        <Text style={styles.mutedText}>{t("league.challenge.noWeeks")}</Text>
      </View>
    );
  }

  if (rosterOpen && selected.id === selectedId) {
    return (
      <ChallengeSquadEditor
        key={selected.id}
        budget={challenge.budget}
        clubs={clubs}
        editable={selected.editable}
        entry={entry}
        gameweekId={selected.id}
        market={market}
        onClose={() => setRosterOpen(false)}
        seasonSlug={seasonSlug}
      />
    );
  }

  const weekLabel = (number: number) =>
    t("team.dashboard.gameweekLabel").replace("{number}", String(number));
  const options = [...challenge.gameweeks].reverse().map(({ id, number }) => ({
    value: id,
    label: weekLabel(number),
  }));
  const dateFormatter = new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const pointsFormatter = new Intl.NumberFormat(language, {
    maximumFractionDigits: 2,
  });
  const rosterLabel = selected.editable
    ? entry
      ? "league.challenge.edit"
      : "league.challenge.enter"
    : "league.challenge.viewSquad";

  return (
    <View style={styles.panel}>
      <View style={panelStyles.toolbar}>
        <FilterSelectButton
          accessibilityLabel={t("league.challenge.selectWeek")}
          expanded={pickerOpen}
          label={weekLabel(selected.number)}
          onPress={() => setPickerOpen((open) => !open)}
        />
        {selected.editable && selected.deadlineAt !== null && (
          <Text style={styles.mutedText}>
            {t("fixtures.deadlineLabel")} ·{" "}
            {dateFormatter.format(selected.deadlineAt)}
          </Text>
        )}
      </View>
      {pickerOpen && (
        <FilterSelectMenu
          accessibilityLabel={t("league.challenge.selectWeek")}
          onClose={() => setPickerOpen(false)}
          onValueChange={(value) => {
            setSelectedId(value as Id<"fantasyGameweeks">);
            setLimit(STANDINGS_PAGE_SIZE);
            setRosterOpen(false);
            setPickerOpen(false);
          }}
          options={options}
          value={selected.id}
        />
      )}
      {selected.editable && (
        <Text style={styles.mutedText}>
          {t("league.challenge.description")}
        </Text>
      )}
      {entry && (
        <Text style={entry.onTime ? styles.mutedText : styles.errorText}>
          {t(
            entry.onTime
              ? "league.challenge.saved"
              : "league.challenge.lateEntry",
          )}
        </Text>
      )}
      {(selected.editable || entry) && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setSelectedId(selected.id);
            setRosterOpen(true);
            setPickerOpen(false);
          }}
          style={[
            styles.primaryButton,
            panelStyles.rosterButton,
            { backgroundColor: theme.primaryColor },
          ]}
        >
          <Text style={styles.primaryButtonText}>{t(rosterLabel)}</Text>
        </Pressable>
      )}
      <Text style={styles.sectionTitle}>{t("league.challenge.results")}</Text>
      {!selected.completed ? (
        <Text style={styles.mutedText}>{t("league.challenge.pending")}</Text>
      ) : standings.length === 0 ? (
        <Text style={styles.mutedText}>{t("league.challenge.empty")}</Text>
      ) : (
        <View style={styles.seasonStatsListCard}>
          {standings.slice(0, limit).map((row) => (
            <View
              key={row.id}
              style={[
                styles.seasonStatsRow,
                row.isMine && { backgroundColor: theme.softColor },
              ]}
            >
              <Text
                style={[
                  styles.seasonStatsPoints,
                  panelStyles.place,
                  row.place <= 3 && { color: theme.primaryColor },
                ]}
              >
                {row.place}
              </Text>
              <Text
                style={[
                  styles.seasonStatsPlayerMain,
                  styles.seasonStatsPlayerName,
                ]}
                numberOfLines={1}
              >
                {formatParticipantName(row.managerName) ||
                  t("user.managerFallback")}
              </Text>
              <Text style={styles.seasonStatsPoints}>
                {pointsFormatter.format(row.points)} {t("league.pointsLabel")}
              </Text>
            </View>
          ))}
          {standings.length > limit && (
            <Pressable
              accessibilityRole="button"
              onPress={() => setLimit((count) => count + STANDINGS_PAGE_SIZE)}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>
                {t("league.challenge.showMore")}
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const panelStyles = StyleSheet.create({
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  rosterButton: { alignSelf: "flex-start" },
  place: { minWidth: 28 },
});
