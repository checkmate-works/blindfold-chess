import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import {
  useTheme,
  borderRadius,
  controlSize,
  controlLabel,
  spacing,
} from "../theme";

type SegmentedControlProps<T extends string> = {
  /** `icon`: a small mark drawn before the label (recall's side discs). */
  options: readonly { value: T; label: string; icon?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  /** Each segment's `testID` is this followed by its value. */
  testIDPrefix: string;
};

/**
 * The web's segmented toggle (FEN's problem source, recall's colour
 * picker): a `bg-secondary` track (`rounded-lg`, `p-1`) with one
 * `rounded-md` segment per choice, the chosen one raised on the card
 * colour. Meant for two or three short choices, so it stays a single row
 * at any width. The AI game's `ColorSwitch` is drawn differently (a
 * sunken muted track, bordered halves with a king each) and is not one.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  testIDPrefix,
}: SegmentedControlProps<T>) {
  const { colors } = useTheme();

  return (
    <View
      style={[styles.track, { backgroundColor: colors.secondary }]}
      accessibilityRole="tablist"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            testID={`${testIDPrefix}${option.value}`}
            style={({ pressed }) => [
              styles.segment,
              {
                backgroundColor: pressed
                  ? colors.muted
                  : selected
                    ? colors.card
                    : "transparent",
                flexDirection: option.icon ? "row" : undefined,
                gap: option.icon ? spacing.sm : undefined,
              },
            ]}
          >
            {option.icon}
            <Text
              style={[
                styles.label,
                {
                  color: selected ? colors.foreground : colors.mutedForeground,
                },
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    borderRadius: borderRadius.button,
    padding: spacing.xs,
  },
  segment: {
    ...controlSize.sm,
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    // Narrow on purpose: the segments share the width equally and centre
    // their label, so the padding only decides when a long label wraps
    // (three segments on a phone leave "オープニング" about 95pt).
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
  },
  label: {
    ...controlLabel,
    textAlign: "center",
  },
});
