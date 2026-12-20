import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  DIFFICULTY_RUNGS,
  difficultyRung,
  type PracticeLevel,
} from "@blindfold-chess/features/practice-registry";

import { fontWeight, spacing, useTheme } from "../../theme";

/**
 * A practice's difficulty band as a small line over its card's title: a row
 * of dots, one lit for Beginner through all four for Expert, then the
 * band's name. The web's card draws the same line (`PracticeLevelDots`).
 *
 * @description
 * The practice tab is narrowed by rank, so this is what tells a player how
 * hard a practice is — above all one no rank asks for, which is listed only
 * under "All". Introduction, which is not a step on the scale, draws the four
 * dots with none lit: where you are before the first level. The dots are
 * decorative; the card reads the band's name out with the rest of it.
 */
export function PracticeLevelLabel({
  level,
}: {
  readonly level: PracticeLevel;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const rung = difficultyRung(level);
  return (
    <View style={styles.row}>
      <View style={styles.dots}>
        {DIFFICULTY_RUNGS.map((slot, i) => (
          <View
            key={slot}
            style={[
              styles.dot,
              {
                backgroundColor: colors.mutedForeground,
                opacity: i <= rung ? 1 : 0.3,
              },
            ]}
          />
        ))}
      </View>
      <Text
        style={[styles.label, { color: colors.mutedForeground }]}
        numberOfLines={1}
      >
        {/* practice.levels.beginner, practice.levels.intermediate,
            practice.levels.advanced, practice.levels.expert,
            practice.levels.introduction */}
        {t(`practice.levels.${level}`)}
      </Text>
    </View>
  );
}

const DOT_SIZE = 6;

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginBottom: -4,
  },
  dots: { flexDirection: "row", gap: 2 },
  dot: { width: DOT_SIZE, height: DOT_SIZE, borderRadius: DOT_SIZE / 2 },
  label: {
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: fontWeight.medium,
  },
});
