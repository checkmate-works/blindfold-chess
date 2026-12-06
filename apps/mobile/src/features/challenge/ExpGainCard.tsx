import { StyleSheet, Text, View } from "react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Card, CardCaption, InfoButton } from "../../components";
import { ExpHelpSheet } from "../account/ExpHelpSheet";
import { StreakLabel } from "../streak/StreakLabel";
import { useStreakNote } from "../streak/use-streak-note";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
  withAlpha,
} from "../../theme";
import type { ChallengeResultSummary } from "./challenge-api";

type Exp = NonNullable<ChallengeResultSummary["exp"]>;

/**
 * The web result's EXP card: the EXP this run earned, the level and how far
 * into it the player is, and "Level Up!" when the run crossed a level. The
 * numbers are the server's (`getExpInfoBySource`), as on the web.
 *
 * Laid out as the result's other panels are: "EXP" is the panel's caption
 * (`CardCaption`), then the level as a label in ink with the run's Exp as
 * its value in the grey of `ListRow`'s values, then the level's bar with
 * how far into the level the player is at its end. The run's Exp was once
 * 18pt bold ink, the loudest text on a result whose score is the accuracy
 * bar above.
 *
 * The "?" beside the caption opens `ExpHelpSheet`, how a run's Exp is
 * counted: the web keeps that in its FAQ, which the app has no page for.
 *
 * The streak (連続練習日数) note sits at the caption row's end, quiet grey
 * like the run's Exp, from two days up. The row's height is the "?" button's
 * touch target, so the note arriving after the card moves nothing. The card
 * is drawn only for a recorded run, after the save that granted its Exp,
 * which is what counted today.
 */
export function ExpGainCard({ exp }: { exp: Exp }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const percent = Math.min(Math.max(exp.progressPercent, 0), 100);
  const [helpOpen, setHelpOpen] = useState(false);
  const streak = useStreakNote(true);

  return (
    <Card padding="md" style={styles.card}>
      <View style={styles.captionRow}>
        <CardCaption>EXP</CardCaption>
        <InfoButton
          accessibilityLabel={t("expHelp.open")}
          onPress={() => setHelpOpen(true)}
          testID="exp-help"
        />
        {streak.days !== null ? (
          <StreakLabel
            text={t("streak.note", { days: streak.days })}
            style={styles.streak}
            textStyle={styles.streakText}
            testID="streak-note"
          />
        ) : null}
      </View>
      <View style={styles.row}>
        <Text style={[styles.level, { color: colors.foreground }]}>
          Lv.{exp.level}
        </Text>
        <Text style={[styles.earned, { color: colors.mutedForeground }]}>
          +{exp.earnedExp} EXP
        </Text>
      </View>
      <View style={styles.barRow}>
        <View
          style={[styles.track, { backgroundColor: colors.secondary }]}
          accessibilityRole="progressbar"
          accessibilityLabel={`Lv.${exp.level}`}
          accessibilityValue={{ min: 0, max: 100, now: percent }}
        >
          <View
            style={[
              styles.fill,
              { backgroundColor: colors.primary, width: `${percent}%` },
            ]}
          />
        </View>
        <Text style={[styles.percent, { color: colors.mutedForeground }]}>
          {percent}%
        </Text>
      </View>
      {exp.levelUp && (
        <View
          style={[
            styles.levelUp,
            { backgroundColor: withAlpha(colors.primary, 0.1) },
          ]}
        >
          <Text style={[styles.levelUpText, { color: colors.primary }]}>
            {t("practiceResult.levelUp")}
          </Text>
        </View>
      )}
      <ExpHelpSheet visible={helpOpen} onClose={() => setHelpOpen(false)} />
    </Card>
  );
}

/** `ExpGainCard`'s line heights as React Native lays its 15pt text out. */
export const EXP_ROW_LINE = 18;

const styles = StyleSheet.create({
  card: {
    gap: 12,
  },
  captionRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  streak: {
    flexShrink: 1,
    marginLeft: "auto",
  },
  streakText: {
    fontSize: fontSize.sm,
    textAlign: "right",
  },
  row: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 12,
  },
  // `ListRow`'s 15pt title on a row that only shows information, and its
  // value.
  level: {
    fontSize: 15,
    fontWeight: fontWeight.medium,
  },
  earned: {
    fontSize: 15,
    fontVariant: ["tabular-nums"],
  },
  barRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  track: {
    flex: 1,
    height: 8,
    borderRadius: borderRadius.full,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: borderRadius.full,
  },
  percent: {
    fontSize: fontSize.xs,
    fontVariant: ["tabular-nums"],
  },
  levelUp: {
    alignSelf: "center",
    borderRadius: borderRadius.full,
    paddingHorizontal: 12,
    paddingVertical: spacing.xs,
  },
  levelUpText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
});
