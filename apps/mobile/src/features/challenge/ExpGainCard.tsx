import { StyleSheet, Text, View } from "react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Card, InfoButton } from "../../components";
import { ExpHelpSheet } from "../account/ExpHelpSheet";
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
 * The "?" beside the label opens `ExpHelpSheet`, how a run's Exp is
 * counted: the web keeps that in its FAQ, which the app has no page for.
 *
 * Ink rather than the web's blue for the figures and the bar: blue is kept
 * for what can be pressed.
 */
export function ExpGainCard({ exp }: { exp: Exp }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const percent = Math.min(Math.max(exp.progressPercent, 0), 100);
  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <Card padding="md" style={styles.card}>
      <View style={styles.row}>
        <View style={styles.labelGroup}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>
            EXP
          </Text>
          <InfoButton
            accessibilityLabel={t("expHelp.open")}
            onPress={() => setHelpOpen(true)}
            testID="exp-help"
          />
        </View>
        <Text style={[styles.earned, { color: colors.foreground }]}>
          +{exp.earnedExp} EXP
        </Text>
      </View>
      <View style={styles.levelBlock}>
        <View style={styles.row}>
          <Text style={[styles.level, { color: colors.foreground }]}>
            Lv.{exp.level}
          </Text>
          <Text style={[styles.percent, { color: colors.mutedForeground }]}>
            {percent}%
          </Text>
        </View>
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

const styles = StyleSheet.create({
  card: {
    gap: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  labelGroup: {
    flexDirection: "row",
    alignItems: "center",
  },
  label: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  earned: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    fontVariant: ["tabular-nums"],
  },
  levelBlock: {
    gap: 6,
  },
  level: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  percent: {
    fontSize: fontSize.xs,
    fontVariant: ["tabular-nums"],
  },
  track: {
    height: 8,
    borderRadius: borderRadius.full,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: borderRadius.full,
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
