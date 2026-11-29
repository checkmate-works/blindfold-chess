import { StyleSheet, Text, View } from "react-native";

import { borderRadius, fontSize, spacing, useTheme } from "../theme";

type ProgressBarProps = {
  /** How far the run is: the question on screen, or the squares visited. */
  current: number;
  /** What `current` counts up to. */
  total: number;
  /**
   * "3 / 20" beside the track instead of above it, a line shorter, for a
   * screen that has to fit everything without scrolling (recall).
   */
  inline?: boolean;
};

/**
 * The web's `ProgressBar` over a free-play run (algebraic notation's
 * questions, the FEN and position-memory problems, knight tour's squares,
 * recall's moves): "3 / 20" in small muted text, `mb-2` over an 8pt
 * fully rounded track on the secondary surface.
 *
 * The web fills it in the text colour; here every progress fill is
 * `primary`, as the level and EXP bars are. In ink the fill read as a
 * thick rule of text rather than a bar, and one screen showed ink and blue
 * bars side by side.
 *
 * The digits are tabular so the label keeps its width as the count grows
 * and does not jitter from one question to the next. The fill is clamped to
 * the track, and an empty run (`total` 0) draws an empty track rather than
 * dividing by zero.
 */
export function ProgressBar({
  current,
  total,
  inline = false,
}: ProgressBarProps) {
  const { colors } = useTheme();
  const ratio = total > 0 ? Math.min(Math.max(current / total, 0), 1) : 0;

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: total, now: current }}
      style={inline ? styles.inline : undefined}
    >
      <Text
        style={[
          styles.label,
          inline && styles.inlineLabel,
          { color: colors.mutedForeground },
        ]}
      >
        {`${current} / ${total}`}
      </Text>
      <View
        style={[
          styles.track,
          inline && styles.inlineTrack,
          { backgroundColor: colors.secondary },
        ]}
      >
        <View
          style={[
            styles.fill,
            { backgroundColor: colors.primary, width: `${ratio * 100}%` },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // `text-sm` with `mb-2` under it.
  label: {
    fontSize: fontSize.sm,
    marginBottom: spacing.sm,
    fontVariant: ["tabular-nums"],
  },
  inline: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: spacing.sm,
  },
  inlineLabel: {
    marginBottom: 0,
  },
  inlineTrack: {
    flex: 1,
  },
  // `h-2 rounded-full`.
  track: {
    height: 8,
    borderRadius: borderRadius.full,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: borderRadius.full,
  },
});
