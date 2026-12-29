import Ionicons from "@react-native-vector-icons/ionicons";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { PerGamePreferences } from "@blindfold-chess/features/game-preferences";
import {
  goalConditions,
  goalFix,
  goalSettingsMet,
  type GameRankGoal,
  type GoalCondition,
} from "@blindfold-chess/features/dojo-journey";
import { playSettingsOf } from "@blindfold-chess/features/game-record";

import { BottomSheet } from "../../../components/BottomSheet";
import { Button } from "../../../components/Button";
import { DoneMark } from "../../../components/DoneMark";
import { fontSize, fontWeight, spacing, useTheme } from "../../../theme";
import { BeltBadge } from "../../dojo/BeltBadge";
import { requirementLabel } from "../../dojo/requirements";

type Props = {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly goal: GameRankGoal;
  /** The settings of the game being set up. */
  readonly preferences: PerGamePreferences;
  /** The position the game starts from; undefined for the standard. */
  readonly startingFen: string | undefined;
  /**
   * How many moves were set up before the game (an opening's line, a PGN's
   * moves); undefined for none. With `startingFen` it says whether the game
   * starts from the standard position, which 1dan asks for.
   */
  readonly setupPlies: number | undefined;
  readonly signedIn: boolean;
  /** Writes the fix into this game's settings, as a row change would. */
  readonly onApply: (updates: Partial<PerGamePreferences>) => void;
};

/**
 * What a won game needs for the next game rank (1kyu, then 1dan), opened
 * from the AI-game setup's header.
 *
 * The requirement itself is one short line on the dojo's rows and buttons;
 * the conditions behind it are set here, on the screen where the game is
 * set up, and each is checked against the settings chosen, with the shared
 * predicates the server grades the won game with: a done mark for one the
 * settings already meet, a cross for one they do not, an info mark for what
 * only the game decides (1dan's peeks, and keeping the board hidden). When
 * a setting can fix a cross, one button applies the smallest such change
 * (`goalFix`, shared with the web's game setup) to this game only, as the rows under it would, and closes the
 * sheet so the board preview shows it.
 */
export function RankGoalSheet({
  visible,
  onClose,
  goal,
  preferences,
  startingFen,
  setupPlies,
  signedIn,
  onApply,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { requirement, rank } = goal;
  const settings = playSettingsOf(preferences);
  const start = { startingFen, setupPlies };
  const conditions = goalConditions(requirement, settings, start);
  const fix = goalFix(requirement, settings, start);
  const ready = goalSettingsMet(requirement, settings, start);

  const fixLabel =
    fix?.pieceColors !== undefined
      ? t("aiGame.rankGoal.apply", {
          setting: t("settings.board.pieceColor"),
          value: t(`settings.board.pieceColorModes.${fix.pieceColors}`),
        })
      : fix?.boardVisibility !== undefined
        ? t("aiGame.rankGoal.apply", {
            setting: t("settings.board.boardVisibility"),
            value: t(`settings.board.boardVisibilities.${fix.boardVisibility}`),
          })
        : undefined;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t("aiGame.rankGoal.title", { rank: t(`ranks.names.${rank}`) })}
    >
      <View style={styles.body}>
        <View style={styles.headline}>
          <BeltBadge slug={rank} size={36} />
          <Text style={[styles.requirement, { color: colors.foreground }]}>
            {requirementLabel(requirement, t)}
          </Text>
        </View>
        <View style={styles.conditions}>
          {conditions.map((condition) => (
            <ConditionRow
              key={condition.key}
              condition={condition}
              maxPeeks={
                requirement.type === "game_publish_win_hidden_board"
                  ? requirement.maxPeeks
                  : 0
              }
            />
          ))}
        </View>
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          {ready ? t("aiGame.rankGoal.ready") : t("aiGame.rankGoal.notReady")}
        </Text>
        {!signedIn && (
          <Text style={[styles.note, { color: colors.mutedForeground }]}>
            {t("aiGame.rankGoal.signInNote")}
          </Text>
        )}
        {fix && fixLabel && (
          <Button
            title={fixLabel}
            icon="options-outline"
            onPress={() => {
              onApply(fix);
              onClose();
            }}
            fullWidth
            testID="rank-goal-apply"
          />
        )}
      </View>
    </BottomSheet>
  );
}

function ConditionRow({
  condition,
  maxPeeks,
}: {
  readonly condition: GoalCondition;
  readonly maxPeeks: number;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  // aiGame.rankGoal.conditions.{constrained,standardStart,boardHidden,peeks}
  const title = t(`aiGame.rankGoal.conditions.${condition.key}`, { maxPeeks });
  // aiGame.rankGoal.details.{constrained,standardStart,boardHidden}
  const detail =
    condition.key === "standardStart"
      ? condition.met
        ? undefined
        : t("aiGame.rankGoal.details.standardStart")
      : condition.key === "peeks"
        ? undefined
        : t(`aiGame.rankGoal.details.${condition.key}`);
  return (
    <View
      style={styles.condition}
      accessible
      accessibilityLabel={[
        title,
        condition.met === true
          ? t("dojo.met")
          : condition.met === false
            ? t("aiGame.rankGoal.notMet")
            : undefined,
        detail,
      ]
        .filter(Boolean)
        .join(", ")}
    >
      <View style={styles.mark}>
        {condition.met === true ? (
          <DoneMark size="sm" />
        ) : (
          <Ionicons
            name={
              condition.met === false
                ? "close-circle"
                : "information-circle-outline"
            }
            size={20}
            color={
              condition.met === false
                ? colors.destructive
                : colors.mutedForeground
            }
          />
        )}
      </View>
      <View style={styles.conditionText}>
        <Text style={[styles.conditionTitle, { color: colors.foreground }]}>
          {title}
        </Text>
        {detail !== undefined && (
          <Text style={[styles.detail, { color: colors.mutedForeground }]}>
            {detail}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: spacing.md,
    paddingBottom: spacing.md,
  },
  headline: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  requirement: {
    flex: 1,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
  },
  conditions: {
    gap: spacing.md,
  },
  condition: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  // Level with the condition's first line, however many lines follow.
  mark: {
    width: 24,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  conditionText: {
    flex: 1,
    gap: 2,
  },
  conditionTitle: {
    fontSize: fontSize.md,
    lineHeight: 22,
  },
  detail: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
