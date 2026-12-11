import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { CardCaption } from "./CardCaption";
import { useResultMistakes } from "./result-mistakes";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../theme";

/**
 * How far the counts inside the bar follow the system text size. The bar is
 * a graph, so its 32pt height stays put rather than growing with the text;
 * at 1.5× the 14pt count is 21pt and still sits inside it, where the
 * largest accessibility sizes would push it past the bar's clipped edges.
 * The legend under the bar repeats both counts at full size.
 */
const COUNT_MAX_FONT_SCALE = 1.5;

type AccuracyBarProps = {
  correct: number;
  total: number;
};

/**
 * The web result's accuracy graph: one bar split into the right answers
 * (green) and the rest (red), each part carrying its count, with a legend
 * under it. A part with nothing in it is left out of the bar but stays in
 * the legend, so "Incorrect: 0" is still said.
 *
 * The legend's incorrect count opens the missed problems when the screen has
 * a problem list that registered them (`useResultMistakes`); otherwise it is
 * plain text.
 *
 * The caption carries no count: the bar already shows the proportion, and the
 * exact figures sit in the result card's stat lines under the graph, where the
 * numbers do not compete with the graph for attention.
 */
export function AccuracyBar({ correct, total }: AccuracyBarProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const mistakes = useResultMistakes();
  const incorrect = Math.max(total - correct, 0);
  const segments = [
    {
      key: "correct",
      value: correct,
      color: colors.success,
      label: colors.successForeground,
    },
    {
      key: "incorrect",
      value: incorrect,
      color: colors.destructive,
      label: colors.destructiveForeground,
    },
  ].filter((segment) => segment.value > 0);

  const incorrectLabel = `${t("practiceResult.incorrect")}: ${incorrect}`;
  const reveal = incorrect > 0 ? mistakes?.reveal : undefined;

  return (
    <View>
      <CardCaption style={styles.caption}>
        {t("practiceResult.accuracy")}
      </CardCaption>
      <View
        style={[styles.track, { backgroundColor: colors.muted }]}
        accessibilityRole="progressbar"
        accessibilityLabel={t("practiceResult.accuracy")}
        accessibilityValue={{ min: 0, max: total, now: correct }}
      >
        {segments.map((segment) => (
          <View
            key={segment.key}
            style={[
              styles.segment,
              {
                backgroundColor: segment.color,
                width: `${total > 0 ? (segment.value / total) * 100 : 0}%`,
              },
            ]}
          >
            <Text
              style={[styles.count, { color: segment.label }]}
              numberOfLines={1}
              maxFontSizeMultiplier={COUNT_MAX_FONT_SCALE}
            >
              {segment.value}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.legend}>
        <LegendItem
          color={colors.success}
          label={`${t("practiceResult.correct")}: ${correct}`}
        />
        <LegendItem
          color={colors.destructive}
          label={incorrectLabel}
          onPress={reveal}
        />
      </View>
    </View>
  );
}

function LegendItem({
  color,
  label,
  onPress,
}: {
  color: string;
  label: string;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const swatch = <View style={[styles.swatch, { backgroundColor: color }]} />;

  if (!onPress) {
    return (
      <View style={styles.legendItem}>
        {swatch}
        <Text style={[styles.legendText, { color: colors.foreground }]}>
          {label}
        </Text>
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      hitSlop={{ left: 8, right: 8 }}
      style={[styles.legendItem, styles.legendLinkItem]}
      testID="result-reveal-mistakes"
    >
      {({ pressed }) => (
        <>
          {swatch}
          <Text
            style={[
              styles.legendText,
              styles.legendLink,
              { color: pressed ? colors.linkPressed : colors.linkPrimary },
            ]}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/** The web's `h-8 rounded-lg` bar, its `text-sm` counts and `text-xs` legend. */
const styles = StyleSheet.create({
  caption: {
    marginBottom: spacing.sm,
  },
  track: {
    flexDirection: "row",
    height: 32,
    borderRadius: borderRadius.md,
    overflow: "hidden",
  },
  segment: {
    alignItems: "center",
    justifyContent: "center",
  },
  count: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    fontVariant: ["tabular-nums"],
  },
  // Wraps so that at large text sizes the two labels stack instead of
  // squeezing each other.
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    columnGap: spacing.md,
    marginTop: spacing.sm,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  // The incorrect count as a link is a 44pt-tall touch target laid out in
  // the row, not ~20pt of text with 12pt of `hitSlop` above and below that
  // reached over the bar and the stat lines under the legend.
  legendLinkItem: {
    minHeight: touchTarget.minSize,
  },
  swatch: {
    width: 12,
    height: 12,
    borderRadius: borderRadius.sm,
  },
  legendText: {
    fontSize: fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
  legendLink: {
    // A text action in the app's blue, not the web's underline.
    fontWeight: fontWeight.semibold,
  },
});
