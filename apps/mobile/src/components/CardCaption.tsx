import { StyleSheet, Text } from "react-native";
import type { ReactNode } from "react";
import type { StyleProp, TextStyle } from "react-native";

import { fontSize, fontWeight, useTheme } from "../theme";

/**
 * The small caption a panel names itself with, drawn inside its frame at
 * the top-left: 12pt bold in the muted grey, exposed as a header.
 *
 * A screen made of panels names every panel this way, or none: a panel
 * captioned inside its frame beside one headed by a `SectionTitle` above it
 * reads as two levels of heading for what are siblings. Home's cards
 * (`RankGoalCard`, `DailyPuzzleCard`, the announcements' `ListSection`
 * eyebrow) and a result's cards (`AccuracyBar`, `ExpGainCard`,
 * `RecordCard`) all use it.
 *
 * The caption only names the panel; the panel's own labels (a row's title,
 * the level) are ink, and its values are the muted grey of `ListRow`'s
 * value, so the caption never competes with what it names.
 */
export function CardCaption({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
}) {
  const { colors } = useTheme();
  return (
    <Text
      accessibilityRole="header"
      style={[styles.caption, { color: colors.mutedForeground }, style]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  caption: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
});
