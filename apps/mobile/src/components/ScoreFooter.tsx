import { View, Text, StyleSheet } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { Check, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { useTheme, fontSize, fontWeight, spacing } from "../theme";

type ScoreFooterProps = {
  correctCount: number;
  incorrectCount: number;
  /** Overrides the footer container's spacing (e.g. a tighter paddingBottom). */
  style?: StyleProp<ViewStyle>;
};

/** Non-interactive running totals shared by training and challenge sessions. */
export function ScoreFooter({
  correctCount,
  incorrectCount,
  style,
}: ScoreFooterProps) {
  const { colors, feedbackColors } = useTheme();
  const { t } = useTranslation();
  const scores = [
    {
      label: t("practiceResult.correct"),
      count: correctCount,
      Icon: Check,
      color: feedbackColors.success,
    },
    {
      label: t("practiceResult.incorrect"),
      count: incorrectCount,
      Icon: X,
      color: feedbackColors.error,
    },
  ];

  return (
    <View style={[styles.footer, style]}>
      {scores.map(({ label, count, Icon, color }) => (
        <View
          key={label}
          style={styles.scoreItem}
          accessible
          accessibilityLabel={`${label}: ${count}`}
          accessibilityRole="text"
        >
          <Icon size={16} color={color} />
          <Text style={[styles.scoreLabel, { color: colors.mutedForeground }]}>
            {label}
          </Text>
          <Text style={[styles.scoreValue, { color: colors.foreground }]}>
            {count}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  scoreItem: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    minHeight: 28,
    gap: spacing.sm,
  },
  scoreLabel: {
    fontSize: fontSize.sm,
    flexShrink: 1,
  },
  scoreValue: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    fontVariant: ["tabular-nums"],
  },
});
