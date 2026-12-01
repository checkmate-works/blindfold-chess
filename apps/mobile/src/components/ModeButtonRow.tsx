import type Ionicons from "@expo/vector-icons/Ionicons";
import type { RefObject } from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";

import { Button } from "./Button";
import { spacing } from "../theme";

type ModeButton = {
  title: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  /** Disables this button alone, on top of the row's `disabled`. */
  disabled?: boolean;
  testID?: string;
  /**
   * Registers this button as a help spotlight target
   * (`useSpotlightTarget`'s result). Attached to the button itself rather
   * than a wrapper, which would undo the row's equal widths and heights.
   */
  spotlightTarget?: {
    ref: RefObject<ViewInstance | null>;
    onLayout: () => void;
  };
};

type ModeButtonRowProps = {
  /** The left, outlined button. */
  secondary: ModeButton;
  /** The right, filled button: the primary action, nearest the thumb. */
  primary: ModeButton;
  disabled?: boolean;
};

/**
 * Two equal-width actions side by side in a footer: the secondary one on
 * the left (outlined), the primary one on the right (filled). Widths stay
 * equal and only the fill tells the primary apart: a narrower button would
 * squeeze its label. The setup screen's Training / Challenge and the result
 * screen's back-to-menu / play-again share it, so a module's footers keep
 * one shape from before a run to after it. A guide's Previous / Next uses
 * it too, with Previous disabled on its own on the first page.
 *
 * Both actions use the shared footer size and stretch to equal height
 * when either translated label wraps.
 */
export function ModeButtonRow({
  secondary,
  primary,
  disabled = false,
}: ModeButtonRowProps) {
  return (
    <View style={styles.row}>
      <Button
        title={secondary.title}
        icon={secondary.icon}
        onPress={secondary.onPress}
        disabled={disabled || secondary.disabled}
        variant="outline"
        size="lg"
        style={styles.button}
        testID={secondary.testID}
        ref={secondary.spotlightTarget?.ref}
        onLayout={secondary.spotlightTarget?.onLayout}
      />
      <Button
        title={primary.title}
        icon={primary.icon}
        onPress={primary.onPress}
        disabled={disabled || primary.disabled}
        size="lg"
        style={styles.button}
        testID={primary.testID}
        ref={primary.spotlightTarget?.ref}
        onLayout={primary.spotlightTarget?.onLayout}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  button: {
    flex: 1,
    flexBasis: 0,
    paddingHorizontal: spacing.sm,
  },
});
