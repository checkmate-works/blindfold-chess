import { View, Text, StyleSheet } from "react-native";
import type { StatItem } from "@blindfold-chess/features/common";
import { AccuracyBar } from "./AccuracyBar";
import { Card } from "./Card";
import { useTheme, fontSize, fontWeight, spacing } from "../theme";

type PracticeResultCardProps = {
  scoreLabel: string;
  scoreValue: string;
  statItems: StatItem[];
  /**
   * The web's accuracy graph: right answers out of the questions asked. When
   * given, it stands in for the big headline, which would only say the same
   * count again.
   */
  accuracy?: { correct: number; total: number };
  /**
   * Small muted lines under the graph, as the web's `ResultStatLine`
   * ("Average Time: 6.7s"): the exact figures behind the graph and the
   * per-answer pace, which are worth reading but not worth a stat tile each.
   */
  statLines?: string[];
};

/**
 * The score panel at the top of a practice result.
 *
 * With an accuracy count the panel opens on the web's graph rather than a
 * 48pt "2 / 4": the web's result has no such number either, and the bar
 * already shows the count, so the headline only took a third of the screen
 * to repeat it. The exact count goes into a small stat line under the graph
 * instead. A result with no right-or-wrong count keeps the headline.
 *
 * The stat grid (big label-over-value tiles) is only drawn when there is
 * something in it, such as the coordinate quiz's points; the times used to
 * fill it, and the elapsed time said nothing the player did not already know.
 */

export function PracticeResultCard({
  scoreLabel,
  scoreValue,
  statItems,
  accuracy,
  statLines = [],
}: PracticeResultCardProps) {
  const { colors, feedbackColors } = useTheme();

  return (
    <Card padding="lg">
      {accuracy && accuracy.total > 0 ? (
        <AccuracyBar correct={accuracy.correct} total={accuracy.total} />
      ) : (
        <View style={styles.scoreContainer}>
          <Text style={[styles.scoreLabel, { color: colors.mutedForeground }]}>
            {scoreLabel}
          </Text>
          {/* Ink, not blue: the accent colour is kept for what can be pressed
            (the primary button, text actions), so the score does not
            compete with the button that starts the next round. */}
          <Text style={[styles.scoreValue, { color: colors.foreground }]}>
            {scoreValue}
          </Text>
        </View>
      )}

      {statLines.length > 0 && (
        <View style={styles.statLines}>
          {statLines.map((line, index) => (
            <Text
              key={index}
              style={[styles.statLine, { color: colors.mutedForeground }]}
            >
              {line}
            </Text>
          ))}
        </View>
      )}

      {statItems.length > 0 && (
        <>
          <View
            style={[styles.divider, { backgroundColor: colors.rowSeparator }]}
          />

          <View style={styles.statsGrid}>
            {statItems.map((item, index) => (
              <View key={index} style={styles.statItem}>
                <Text
                  style={[styles.statLabel, { color: colors.mutedForeground }]}
                >
                  {item.label}
                </Text>
                <Text
                  style={[
                    styles.statValue,
                    { color: colors.foreground },
                    item.highlight && { color: feedbackColors.success },
                  ]}
                >
                  {item.value}
                </Text>
              </View>
            ))}
          </View>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  scoreContainer: {
    alignItems: "center",
    paddingVertical: spacing.md,
  },
  scoreLabel: {
    fontSize: fontSize.sm,
    marginBottom: spacing.xs,
  },
  scoreValue: {
    fontSize: 48,
    fontWeight: fontWeight.bold,
  },
  // The web's `mt-4 space-y-1` of `text-sm text-center text-muted-foreground`.
  statLines: {
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  statLine: {
    fontSize: fontSize.sm,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  divider: {
    height: 1,
    marginVertical: spacing.md,
  },
  // Centred: a grid of one (quadrants' time) or three (coordinate quiz's
  // points and times) would otherwise hang to the left.
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: spacing.md,
  },
  statItem: {
    width: "45%",
    alignItems: "center",
    paddingVertical: spacing.sm,
  },
  statLabel: {
    fontSize: fontSize.sm,
    marginBottom: spacing.xs,
  },
  statValue: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.semibold,
  },
});
