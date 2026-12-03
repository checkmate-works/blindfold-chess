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

/**
 * Non-interactive running totals shared by training and challenge sessions.
 *
 * Each total is a tinted round badge holding a check or a cross, then the
 * count — the same drawing as the web `ScoreCounter`, so the two apps read
 * alike. The words "correct" / "incorrect" are not drawn: beside a green
 * check and a red cross they only repeat the icon, and in the longer locales
 * they crowd a 375pt row. A screen reader cannot see the colour or the
 * glyph, so the words stay in the accessibility label.
 */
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
      badgeColor: feedbackColors.successSoft,
    },
    {
      label: t("practiceResult.incorrect"),
      count: incorrectCount,
      Icon: X,
      color: feedbackColors.error,
      badgeColor: feedbackColors.errorSoft,
    },
  ];

  return (
    <View style={[styles.footer, style]}>
      {scores.map(({ label, count, Icon, color, badgeColor }) => (
        <View
          key={label}
          style={styles.scoreItem}
          accessible
          accessibilityLabel={`${label}: ${count}`}
          accessibilityRole="text"
        >
          <View style={[styles.iconBadge, { backgroundColor: badgeColor }]}>
            <Icon size={16} color={color} />
          </View>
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
    gap: spacing.xxl,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  scoreItem: {
    flexDirection: "row",
    alignItems: "center",
    // 12pt, the web counter's `gap-3`; the spacing scale has no step for it.
    gap: 12,
  },
  iconBadge: {
    padding: spacing.sm,
    borderRadius: 999,
  },
  scoreValue: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    fontVariant: ["tabular-nums"],
  },
});
