import Ionicons from "@react-native-vector-icons/ionicons";
import type { IoniconsIconName } from "@react-native-vector-icons/ionicons";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { contentColumn } from "../layout";
import { borderRadius, shadows, spacing, useTheme } from "../theme";

/** Material's regular floating button; above both platforms' touch minimum. */
const SIZE = 56;
const ICON_SIZE = 28;

/** From the button to the side of the column and to the bottom inset. */
const MARGIN = spacing.md;

/**
 * How much the button takes above the bottom inset, for scrolling content
 * whose inset the OS adds by itself (`TabScrollView`); elsewhere use
 * `useFloatingActionButtonClearance`, which includes it.
 */
export const FLOATING_ACTION_BUTTON_ROOM = MARGIN + SIZE;

type Props = {
  icon: IoniconsIconName;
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
 * itself. Two things on the screen have to make room for it: the scrolling
 * content pads its end by `useFloatingActionButtonClearance`, so that the
 * last row can be scrolled out from under the button, and a `Snackbar` goes
 * in an `AboveFloatingActionButton`.
 *
 * On a tab's entry screen both go in a `FloatingOverTab` after the
 * `TabScrollView`, whose end is padded by `FLOATING_ACTION_BUTTON_ROOM`.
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
 * A wide button in the floating button's place while a tab's list is in a
 * mode of its own (picking games to delete): `children` across the column,
 * as tall as the round button at most, so that what makes room for that one
 * (`FLOATING_ACTION_BUTTON_ROOM`) makes room for this one too.
 *
 * A pushed screen pins such a button in a `BottomBar`. A tab cannot: on iOS
 * the tab bar lies over the bottom of the screen, and the bar would be
 * behind it. This keeps clear of the tab bar as the round button does.
 */
export function FloatingActionBar({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <SafeAreaView
      edges={["bottom"]}
      pointerEvents="box-none"
      style={[styles.host, styles.barHost]}
    >
      <View style={[styles.bar, { backgroundColor: colors.card }]}>
        {children}
      </View>
    </SafeAreaView>
  );
}

/**
 * How much of the screen's bottom the button takes, from the screen's edge
 * to the button's top.
 */
export function useFloatingActionButtonClearance(): number {
  return useSafeAreaInsets().bottom + FLOATING_ACTION_BUTTON_ROOM;
}

/**
 * The area of the screen that ends at the button's top, for the `Snackbar`
 * that would otherwise cover the button. Touches outside the children pass
 * through to what is under it.
 *
 * It is lifted by the button and its margin alone: the snackbar's own
 * `SafeAreaView` adds the bottom inset wherever it is laid out, since both
 * platforms take that inset from the screen and not from the view's frame.
 */
export function AboveFloatingActionButton({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <View pointerEvents="box-none" style={styles.above}>
      {children}
    </View>
  );
}

/**
 * What floats over a tab's entry screen: the button and the snackbars above
 * it, laid over the `TabScrollView` in the same column, so that on a wide
 * window the button is at the corner of the list and not of the window.
 *
 * It comes after the scroll view, never around it: the native header and the
 * tab bar look for the scroll view as the screen's first view. Touches
 * outside the children pass through to the list.
 */
export function FloatingOverTab({ children }: { children: ReactNode }) {
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <View pointerEvents="box-none" style={styles.tabColumn}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tabColumn: {
    ...contentColumn,
    flex: 1,
  },
  above: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: FLOATING_ACTION_BUTTON_ROOM,
  },
  host: {
    position: "absolute",
    right: 0,
    bottom: 0,
  },
  barHost: {
    left: 0,
  },
  // Opaque under the button, whose disabled look lets through what is below.
  bar: {
    margin: MARGIN,
    borderRadius: borderRadius.button,
    ...shadows.lg,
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
