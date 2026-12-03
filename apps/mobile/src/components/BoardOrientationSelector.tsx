import { Pressable, StyleSheet, Text, View } from "react-native";
import { Check } from "lucide-react-native";
import { boardThemeColors } from "@blindfold-chess/ui";
import type { BoardOrientation } from "@blindfold-chess/types";

import { useGamePreferences } from "../lib/game-preferences";
import {
  useTheme,
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
} from "../theme";

const ORIENTATIONS: readonly BoardOrientation[] = ["white", "black", "random"];

const SWATCH_SIZE = 64;
const BADGE_SIZE = 22;

type BoardOrientationSelectorProps = {
  label: string;
  value: BoardOrientation;
  onChange: (orientation: BoardOrientation) => void;
  /** How each option reads under its swatch. */
  formatOption: (orientation: BoardOrientation) => string;
};

/**
 * Board orientation as three swatches in the player's board theme — a light
 * square for White, a dark one for Black, half of each for Random — the
 * web's `BoardOrientationSelector`. The chosen swatch takes the primary
 * border and check badge; all options keep their size and legibility.
 *
 * One touch the web has no use for: a check badge on the chosen swatch,
 * as iOS's Light / Dark appearance picker marks its choice, so the choice
 * does not rest on the border colour alone. It makes no vibration, like the
 * app's other pickers (`SelectableChip`, `FilterChips`, `SelectRow`): the
 * badge moving is feedback enough for a tap.
 */
export function BoardOrientationSelector({
  label,
  value,
  onChange,
  formatOption,
}: BoardOrientationSelectorProps) {
  const { colors } = useTheme();
  const { preferences } = useGamePreferences();
  const board = boardThemeColors[preferences.boardTheme];

  const select = (orientation: BoardOrientation) => {
    if (orientation === value) return;
    onChange(orientation);
  };

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.foreground }]}>{label}</Text>
      <View style={styles.options} accessibilityRole="radiogroup">
        {ORIENTATIONS.map((orientation) => {
          const selected = orientation === value;
          const optionLabel = formatOption(orientation);
          return (
            <Pressable
              key={orientation}
              onPress={() => select(orientation)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={optionLabel}
              testID={`orientation-${orientation}`}
              style={({ pressed }) => [
                styles.option,
                { backgroundColor: pressed ? colors.muted : "transparent" },
              ]}
            >
              <View>
                <View
                  style={[
                    styles.swatch,
                    {
                      borderColor: selected ? colors.primary : colors.border,
                      backgroundColor:
                        orientation === "black" ? board.dark : board.light,
                    },
                  ]}
                >
                  {orientation === "random" && (
                    <View
                      style={[styles.half, { backgroundColor: board.dark }]}
                    />
                  )}
                </View>
                {selected && (
                  <View
                    style={[
                      styles.badge,
                      {
                        backgroundColor: colors.primary,
                        borderColor: colors.card,
                      },
                    ]}
                  >
                    <Check
                      size={13}
                      color={colors.primaryForeground}
                      strokeWidth={3.5}
                    />
                  </View>
                )}
              </View>
              <Text
                style={[
                  styles.optionLabel,
                  {
                    color: selected
                      ? colors.foreground
                      : colors.mutedForeground,
                  },
                ]}
              >
                {optionLabel}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: spacing.md,
  },
  label: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  options: {
    flexDirection: "row",
    justifyContent: "center",
    gap: spacing.md,
    flexWrap: "wrap",
  },
  option: {
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: borderRadius.button,
  },
  swatch: {
    width: SWATCH_SIZE,
    height: SWATCH_SIZE,
    borderRadius: borderRadius.md,
    borderWidth: 2,
    overflow: "hidden",
    alignItems: "flex-end",
  },
  half: {
    width: "50%",
    height: "100%",
  },
  badge: {
    position: "absolute",
    top: -BADGE_SIZE / 3,
    right: -BADGE_SIZE / 3,
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    borderRadius: BADGE_SIZE / 2,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  optionLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
});
