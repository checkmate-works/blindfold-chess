import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { borderRadius, shadows, spacing, useTheme } from "../theme";

/** Material's regular floating button; above both platforms' touch minimum. */
const SIZE = 56;
const ICON_SIZE = 28;

/** From the button to the side of the column and to the bottom inset. */
const MARGIN = spacing.md;

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  /** What a screen reader says; the glyph is all that is drawn. */
  accessibilityLabel: string;
  testID?: string;
};

/**
 * The one thing a list lets the player add, as a round button floating over
 * the list's bottom right corner, where it stays while the list scrolls.
 *
 * @description
 * At most one on a screen, for creating what the screen lists; anything else
 * is a row, a header button or a `BottomBar`. It is the one control that
 * casts a shadow: the app's surfaces are flat because they rest on the page,
 * while this lies over content that moves under it.
 *
 * Render it as a child of a pushed `Screen` whose `edges` leave out the
 * bottom, after the scrolling content; it keeps clear of the home indicator
 * itself. Two things on the screen have to make room for it, both by
 * `useFloatingActionButtonClearance`: the scrolling content pads its end, so
 * that the last row can be scrolled out from under the button, and a
 * `Snackbar` goes in a container that ends above it.
 */
export function FloatingActionButton({
  icon,
  onPress,
  accessibilityLabel,
  testID,
}: Props) {
  const { colors } = useTheme();
  return (
    <SafeAreaView
      edges={["bottom", "right"]}
      pointerEvents="box-none"
      style={styles.host}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: pressed ? colors.primaryPressed : colors.primary },
        ]}
      >
        <Ionicons
          name={icon}
          size={ICON_SIZE}
          color={colors.primaryForeground}
        />
      </Pressable>
    </SafeAreaView>
  );
}

/**
 * How much of the screen's bottom the button takes, from the screen's edge
 * to the button's top.
 */
export function useFloatingActionButtonClearance(): number {
  return useSafeAreaInsets().bottom + MARGIN + SIZE;
}

const styles = StyleSheet.create({
  host: {
    position: "absolute",
    right: 0,
    bottom: 0,
  },
  button: {
    width: SIZE,
    height: SIZE,
    marginRight: MARGIN,
    marginBottom: MARGIN,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: borderRadius.full,
    ...shadows.lg,
  },
});
