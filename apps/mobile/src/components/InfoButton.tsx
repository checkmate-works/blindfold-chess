import Ionicons from "@react-native-vector-icons/ionicons";
import { Pressable, StyleSheet } from "react-native";

import { borderRadius, touchTarget, useTheme } from "../theme";

type Props = {
  accessibilityLabel: string;
  onPress: () => void;
  testID?: string;
};

/** The glyph's size, a little over the caption text it sits beside. */
const ICON_SIZE = 18;

/**
 * How far the square reaches above and below the glyph, taken back with
 * negative margins so the line keeps the glyph's height. Across, the
 * square keeps its width: the space either side of the glyph is the gap
 * between it and the label it explains.
 */
export const INFO_BUTTON_OVERHANG = (touchTarget.actionSize - ICON_SIZE) / 2;

/**
 * A small "?" beside a figure or label (the Exp card, the level bar) that
 * opens a sheet explaining it, in the muted ink of the caption it sits by.
 *
 * @description
 * The glyph is drawn at caption size, but the button is a real 44pt (iOS)
 * / 48dp (Android) square, as every control's target is: negative margins
 * let it overhang the line above and below instead of making the line that
 * tall. A
 * header's trailing "?" is a `HeaderIconButton`, sized for the header.
 */
export function InfoButton({ accessibilityLabel, onPress, testID }: Props) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: pressed ? colors.muted : "transparent" },
      ]}
    >
      <Ionicons
        name="help-circle-outline"
        size={ICON_SIZE}
        color={colors.mutedForeground}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    marginVertical: -INFO_BUTTON_OVERHANG,
    borderRadius: borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
