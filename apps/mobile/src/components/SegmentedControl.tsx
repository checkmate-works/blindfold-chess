import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import {
  useTheme,
  borderRadius,
  controlSize,
  controlLabel,
  spacing,
} from "../theme";
import { UnreadDot } from "./UnreadDot";

type SegmentedControlProps<T extends string> = {
  options: readonly {
    value: T;
    label: string;
    /** A small mark drawn before the label (recall's side discs). */
    icon?: ReactNode;
    /** Something unread waits on this side: a dot at the label's corner. */
    badge?: boolean;
    /**
     * What a screen reader says for the segment in place of `label`. Give it
     * with `badge`: the dot is not read out.
     */
    accessibilityLabel?: string;
  }[];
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
 *
 * @description
 * A `badge` is the app's `UnreadDot`, laid over the label's top trailing
 * corner outside the layout. Beside the label it would take up room of its
 * own, and the centred label would jump sideways the moment the dot goes,
 * under the thumb that has just read the last item. The dot is not read
 * out, so saying that something is unread is the caller's part, through the
 * option's `accessibilityLabel`.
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
            accessibilityLabel={option.accessibilityLabel}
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
            <View style={styles.labelBox}>
              <Text
                style={[
                  styles.label,
                  {
                    color: selected
                      ? colors.foreground
                      : colors.mutedForeground,
                  },
                ]}
              >
                {option.label}
              </Text>
              {option.badge ? (
                <UnreadDot
                  testID={`${testIDPrefix}${option.value}-badge`}
                  style={styles.badge}
                />
              ) : null}
            </View>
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
  // A View does not shrink by default. Without this, a long label beside an
  // icon keeps its one-line width and pushes both past the segment's edges
  // instead of wrapping.
  labelBox: {
    flexShrink: 1,
  },
  label: {
    ...controlLabel,
    textAlign: "center",
  },
  // The 9pt dot, a point clear of the label's trailing edge.
  badge: {
    position: "absolute",
    top: -2,
    right: -10,
  },
});
