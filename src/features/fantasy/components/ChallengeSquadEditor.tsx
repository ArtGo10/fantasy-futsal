import { FlashList } from "@shopify/flash-list";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { Plus } from "lucide-react-native";
import { useMemo, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import type { Id } from "../../../../convex/_generated/dataModel";
import { FANTASY_MAX_PLAYERS_PER_CLUB } from "../../../../convex/fantasyRoster";
import { ClearableTextInput } from "../../../components/common/ClearableTextInput";
import { LoadingBlock } from "../../../components/common/LoadingBlock";
import { useI18n } from "../../../i18n/I18nProvider";
import type { TranslationKey } from "../../../i18n/translations";
import { api } from "../../../lib/convexApi";
import { styles } from "../../../styles";
import { radii, spacing } from "../../../theme/tokens";
import { normalizeFantasySearchValue } from "../utils/localizedFantasyData";
import { useFantasySeasonTheme } from "../utils/seasonThemeContext";
import {
  SQUAD_SLOT_DEFINITIONS,
  type SquadSlotDefinition,
} from "../utils/squadSlots";
import { BottomSheet } from "./BottomSheet";
import {
  FantasyPlayerListRow,
  FantasyPlayerListSeparator,
  formatFantasyPlayerListName,
  type FantasyPlayerListRowClub,
  type FantasyPlayerListRowPlayer,
} from "./FantasyPlayerListRow";
import { TeamKitAvatar } from "./TeamKitAvatar";

type Challenge = NonNullable<typeof api.fantasy.gameweekChallenge._returnType>;
type ChallengeEntry = NonNullable<Challenge["entry"]>;
type ChallengePick = ChallengeEntry["picks"][number];
export type ChallengeMarketPlayer = FantasyPlayerListRowPlayer & {
  id: Id<"fantasyPlayers">;
  clubId: Id<"fantasyClubs"> | null;
};
export type ChallengeClub = FantasyPlayerListRowClub & { id: string };

const ROLES = ["starter", "bench", "reserve"] as const;
const SAVE_ERRORS = new Set([
  "league.challenge.deadlinePassed",
  "league.challenge.playerUnavailable",
  "team.builder.budgetExceeded",
]);

export function ChallengeSquadEditor({
  budget,
  clubs,
  editable,
  entry,
  gameweekId,
  market,
  onClose,
  seasonSlug,
}: {
  budget: number;
  clubs: ChallengeClub[] | undefined;
  editable: boolean;
  entry: Challenge["entry"];
  gameweekId: Id<"fantasyGameweeks">;
  market: ChallengeMarketPlayer[] | undefined;
  onClose: () => void;
  seasonSlug: string;
}) {
  const { language, t } = useI18n();
  const theme = useFantasySeasonTheme();
  const { height } = useWindowDimensions();
  const save = useMutation(api.fantasy.saveGameweekChallenge);
  const [picks, setPicks] = useState(entry?.picks ?? []);
  const [slot, setSlot] = useState<SquadSlotDefinition | null>(null);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<TranslationKey | null>(null);

  const clubsById = useMemo(
    () => new Map((clubs ?? []).map((club) => [club.id, club])),
    [clubs],
  );
  const marketById = useMemo(
    () => new Map((market ?? []).map((player) => [player.id, player])),
    [market],
  );
  const shownPicks = editable ? picks : (entry?.picks ?? picks);
  const bySlot = new Map(shownPicks.map((pick) => [pick.rosterSlot, pick]));
  const totalCost = editable
    ? Number(
        picks
          .reduce(
            (total, pick) =>
              total + (marketById.get(pick.playerId)?.price ?? pick.price),
            0,
          )
          .toFixed(1),
      )
    : (entry?.cost ?? 0);
  const budgetLimit = editable ? budget : (entry?.budget ?? budget);
  const validation = market
    ? getDraftError(picks, totalCost, budgetLimit, marketById)
    : null;
  const activePick = slot ? bySlot.get(slot.rosterSlot) : undefined;
  const term = normalizeFantasySearchValue(search);
  const availablePlayers = useMemo(() => {
    if (!slot) return [];
    const assigned = new Map(picks.map((pick) => [pick.playerId, pick]));
    const clubCounts = new Map<string, number>();
    for (const pick of picks) {
      if (pick.rosterSlot === slot.rosterSlot) continue;
      const clubId = marketById.get(pick.playerId)?.clubId ?? pick.clubId;
      clubCounts.set(clubId, (clubCounts.get(clubId) ?? 0) + 1);
    }
    return (market ?? [])
      .filter(
        (player) =>
          player.position === slot.position &&
          player.clubId &&
          player.status !== "left" &&
          normalizeFantasySearchValue(
            `${player.displayName} ${player.clubName ?? ""}`,
          ).includes(term),
      )
      .sort((a, b) => a.displayName.localeCompare(b.displayName, language))
      .map((player) => {
        const role = assigned.get(player.id)?.squadRole;
        return {
          player,
          role,
          disabled:
            !role &&
            (clubCounts.get(player.clubId!) ?? 0) >=
              FANTASY_MAX_PLAYERS_PER_CLUB,
        };
      });
  }, [language, market, marketById, picks, slot, term]);

  function choosePlayer(player: ChallengeMarketPlayer) {
    if (!slot || !player.clubId) return;
    const assigned = picks.find((pick) => pick.playerId === player.id);
    if (assigned) {
      if (assigned.rosterSlot !== slot.rosterSlot) {
        setPicks((current) =>
          current.map((pick) => {
            if (pick.rosterSlot === assigned.rosterSlot)
              return movePick(pick, slot);
            if (pick.rosterSlot === slot.rosterSlot)
              return movePick(pick, assigned);
            return pick;
          }),
        );
      }
      setSlot(null);
      setError(null);
      return;
    }
    const pick: ChallengePick = {
      playerId: player.id,
      rosterSlot: slot.rosterSlot,
      squadRole: slot.squadRole,
      isCaptain: activePick?.isCaptain ?? false,
      isViceCaptain: activePick?.isViceCaptain ?? false,
      clubId: player.clubId,
      displayName: player.displayName,
      firstName: player.firstName ?? undefined,
      lastName: player.lastName ?? "",
      position: player.position,
      price: player.price,
    };
    setPicks((current) => [
      ...current.filter((item) => item.rosterSlot !== slot.rosterSlot),
      pick,
    ]);
    setError(null);
    setSlot(null);
  }

  function assignLeadership(role: "isCaptain" | "isViceCaptain") {
    if (!activePick || activePick.squadRole === "reserve") return;
    const otherRole = role === "isCaptain" ? "isViceCaptain" : "isCaptain";
    setPicks((current) =>
      current.map((pick) =>
        pick.rosterSlot === activePick.rosterSlot
          ? { ...pick, [role]: true, [otherRole]: false }
          : { ...pick, [role]: false },
      ),
    );
    setError(null);
    setSlot(null);
  }

  async function saveSquad() {
    if (!editable || saving || validation) return;
    setSaving(true);
    setError(null);
    try {
      await save({
        seasonSlug,
        gameweekId,
        picks: picks.map(
          ({ playerId, rosterSlot, squadRole, isCaptain, isViceCaptain }) => ({
            playerId,
            rosterSlot,
            isStarter: squadRole === "starter",
            isCaptain,
            isViceCaptain,
          }),
        ),
      });
      onClose();
    } catch (reason) {
      const code = reason instanceof ConvexError ? reason.data : null;
      setError(
        typeof code === "string" && SAVE_ERRORS.has(code)
          ? (code as TranslationKey)
          : "league.challenge.saveFailed",
      );
    } finally {
      setSaving(false);
    }
  }

  const formatter = new Intl.NumberFormat(language, {
    maximumFractionDigits: 1,
  });
  const renderPick = (definition: SquadSlotDefinition) => {
    const pick = bySlot.get(definition.rosterSlot);
    const player =
      pick && editable ? (marketById.get(pick.playerId) ?? pick) : pick;
    const clubName = pick
      ? (clubsById.get(player?.clubId ?? pick.clubId)?.name ?? null)
      : null;
    const positionKey =
      definition.position === "goalkeeper" ? "goalkeeper" : "universal";
    const label = player
      ? formatFantasyPlayerListName(player)
      : t(`players.position.${positionKey}`);
    const leadership = pick?.isCaptain
      ? "captain"
      : pick?.isViceCaptain
        ? "viceCaptain"
        : null;
    return (
      <Pressable
        key={definition.rosterSlot}
        accessibilityRole="button"
        disabled={!editable || saving}
        onPress={() => {
          setSearch("");
          setSlot(definition);
        }}
        style={styles.seasonStatsRow}
      >
        {player ? (
          <TeamKitAvatar
            clubName={clubName}
            displayName={player.displayName}
            position={player.position}
            size="sm"
          />
        ) : (
          <Plus size={22} color={theme.primaryColor} />
        )}
        <View style={styles.seasonStatsPlayerMain}>
          <Text style={styles.seasonStatsPlayerName} numberOfLines={1}>
            {label}
          </Text>
          {clubName && (
            <Text style={styles.seasonStatsPlayerClub} numberOfLines={1}>
              {clubName}
            </Text>
          )}
        </View>
        {leadership && (
          <Text
            style={[styles.seasonStatsPoints, { color: theme.primaryColor }]}
            accessibilityLabel={t(`playerDetails.${leadership}`)}
          >
            {t(`team.leadership.${leadership}Short`)}
          </Text>
        )}
        {player && (
          <Text style={styles.mutedText}>
            {formatter.format(player.price)}M
          </Text>
        )}
      </Pressable>
    );
  };

  return (
    <View style={styles.panel}>
      <View style={editorStyles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          disabled={saving}
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryButtonText}>{t("auth.back")}</Text>
        </Pressable>
        <Text style={styles.sectionTitle}>
          {formatter.format(totalCost)} / {formatter.format(budgetLimit)}M
        </Text>
        <Text style={styles.mutedText}>
          {shownPicks.length} / {SQUAD_SLOT_DEFINITIONS.length}
        </Text>
      </View>
      <View style={editorStyles.groups}>
        {ROLES.map((role) => (
          <View
            key={role}
            style={[styles.seasonStatsListCard, editorStyles.group]}
          >
            <Text style={styles.seasonStatsSectionLabel}>
              {t(`team.role.${role}`)}
            </Text>
            {SQUAD_SLOT_DEFINITIONS.filter(
              (definition) => definition.squadRole === role,
            ).map(renderPick)}
          </View>
        ))}
      </View>
      {editable && (
        <>
          {(error ?? validation) && (
            <Text
              style={
                error || picks.length === SQUAD_SLOT_DEFINITIONS.length
                  ? styles.errorText
                  : styles.mutedText
              }
            >
              {t((error ?? validation)!)}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            disabled={saving || validation !== null || !market}
            onPress={() => void saveSquad()}
            style={[
              styles.primaryButton,
              {
                backgroundColor: theme.primaryColor,
                opacity: saving || validation !== null || !market ? 0.55 : 1,
              },
            ]}
          >
            <Text style={styles.primaryButtonText}>
              {t(saving ? "league.saving" : "team.saveButton")}
            </Text>
          </Pressable>
        </>
      )}
      <BottomSheet
        visible={editable && slot !== null}
        onClose={() => setSlot(null)}
        contentScrollEnabled={false}
        keyboardAvoidingEnabled
      >
        <View style={editorStyles.picker}>
          <Text style={styles.sectionTitle}>
            {t(
              slot?.position === "goalkeeper"
                ? "players.position.goalkeeper"
                : "players.position.universal",
            )}
          </Text>
          {activePick && (
            <View style={editorStyles.actions}>
              {slot?.squadRole !== "reserve" &&
                (["isCaptain", "isViceCaptain"] as const).map((role) => (
                  <Pressable
                    key={role}
                    accessibilityRole="button"
                    accessibilityState={{ selected: activePick[role] }}
                    onPress={() => assignLeadership(role)}
                    style={styles.secondaryButton}
                  >
                    <Text style={styles.secondaryButtonText}>
                      {t(
                        role === "isCaptain"
                          ? "playerDetails.captain"
                          : "playerDetails.viceCaptain",
                      )}
                    </Text>
                  </Pressable>
                ))}
              <Pressable
                accessibilityRole="button"
                style={styles.secondaryButton}
                onPress={() => {
                  setPicks((current) =>
                    current.filter(
                      (pick) => pick.rosterSlot !== activePick.rosterSlot,
                    ),
                  );
                  setError(null);
                  setSlot(null);
                }}
              >
                <Text style={styles.secondaryButtonText}>
                  {t("playerDetails.remove")}
                </Text>
              </Pressable>
            </View>
          )}
          <ClearableTextInput
            accessibilityLabel={t("market.searchPlaceholder")}
            placeholder={t("market.searchPlaceholder")}
            value={search}
            onChangeText={setSearch}
            style={styles.input}
          />
          <View style={{ height: Math.min(420, height * 0.48) }}>
            {market === undefined ? (
              <LoadingBlock />
            ) : (
              <FlashList
                data={availablePlayers}
                keyExtractor={({ player }) => player.id}
                keyboardShouldPersistTaps="handled"
                ItemSeparatorComponent={FantasyPlayerListSeparator}
                ListEmptyComponent={
                  <Text style={styles.mutedText}>
                    {t(
                      term
                        ? "team.noPlayersSearchResults"
                        : "team.noPlayersForSlot",
                    )}
                  </Text>
                }
                renderItem={({ item: { player, role, disabled } }) => (
                  <FantasyPlayerListRow
                    player={player}
                    club={
                      player.clubId
                        ? (clubsById.get(player.clubId) ?? null)
                        : null
                    }
                    t={t}
                    isDisabled={disabled}
                    isSelected={activePick?.playerId === player.id}
                    onPress={choosePlayer}
                    stateLabel={role ? t(`team.role.${role}`) : null}
                  />
                )}
              />
            )}
          </View>
        </View>
      </BottomSheet>
    </View>
  );
}

function movePick(
  pick: ChallengePick,
  target: Pick<ChallengePick, "rosterSlot" | "squadRole">,
): ChallengePick {
  return {
    ...pick,
    rosterSlot: target.rosterSlot,
    squadRole: target.squadRole,
    isCaptain: target.squadRole !== "reserve" && pick.isCaptain,
    isViceCaptain: target.squadRole !== "reserve" && pick.isViceCaptain,
  };
}

function getDraftError(
  picks: ChallengePick[],
  cost: number,
  budget: number,
  market: Map<Id<"fantasyPlayers">, ChallengeMarketPlayer>,
): TranslationKey | null {
  if (picks.length !== SQUAD_SLOT_DEFINITIONS.length)
    return "team.builder.incomplete";
  if (cost > budget) return "team.builder.budgetExceeded";
  const clubs = new Map<string, number>();
  for (const pick of picks) {
    const player = market.get(pick.playerId);
    const clubId = player?.clubId;
    if (!clubId) return "league.challenge.playerUnavailable";
    const definition = SQUAD_SLOT_DEFINITIONS.find(
      (slot) => slot.rosterSlot === pick.rosterSlot,
    );
    if (definition?.position !== player.position)
      return "team.playerPicker.wrongPosition";
    const count = (clubs.get(clubId) ?? 0) + 1;
    if (count > FANTASY_MAX_PLAYERS_PER_CLUB)
      return "league.challenge.clubLimit";
    clubs.set(clubId, count);
  }
  if (!picks.some((pick) => pick.isCaptain))
    return "team.builder.captainRequired";
  if (!picks.some((pick) => pick.isViceCaptain))
    return "team.builder.viceCaptainRequired";
  return null;
}

const editorStyles = StyleSheet.create({
  actions: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  groups: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: spacing.md,
  },
  group: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 240,
    width: undefined,
    maxWidth: "100%",
  },
  picker: {
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    borderRadius: radii.md,
  },
});
