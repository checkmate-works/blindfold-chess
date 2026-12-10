import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Edge } from "react-native-safe-area-context";

import { contentColumn, wideContentColumn } from "../layout";
import { useTheme } from "../theme";

type Props = {
  children: ReactNode;
  /**
   * Which insets the screen respects. Omitted means all four, matching
   * `SafeAreaView`'s own default: a screen inside the tab navigator passes
   * `["top"]` because the tab bar already clears the bottom inset, a screen
   * pushed on top of it passes `["bottom"]` because the header clears the top,
   * and a full-bleed session screen passes nothing.
   */
  edges?: readonly Edge[];
  /**
   * Style of the element that holds the children (the content column), so
   * `justifyContent`, `gap` or padding lay the children out as they always
   * have. A `backgroundColor` here also paints the window either side of
   * the column.
   */
  style?: StyleProp<ViewStyle>;
  /**
   * The screen holds a collection laid out in columns (`CollectionGrid`,
   * `ListSection` with `collection`): its column grows to
   * `WIDE_CONTENT_MAX_WIDTH` (960) so that two columns each have a phone's
   * width. Not for a screen of running text or a form.
   */
  wide?: boolean;
  /**
   * The children take the whole window, with no column. Only for a frame
   * that divides the window itself (`SessionScreen`, for a session laid
   * out side by side); wins over `wide`.
   */
  fullWindow?: boolean;
  /**
   * Drawn under the column, across the whole window: a `BottomBar`, whose
   * band then reaches the window's sides on a tablet while its buttons keep
   * to the column's width. Leave `"bottom"` out of `edges` with it, as the
   * bar pads the home indicator itself.
   */
  footer?: ReactNode;
};

/**
 * The outermost element of a screen: fills its parent and paints the page
 * (`colors.page`, white) behind the safe-area insets. Not
 * the grey `background` color: that is the recessed fill laid on panels.
 *
 * Every screen needs the background painted here rather than on an inner view,
 * because the inset padding belongs to this element — leave it transparent and
 * the notch and home-indicator strips show whatever the navigator put behind
 * them, which is the wrong color in one of the two themes.
 *
 * The content sits in a column capped at `CONTENT_MAX_WIDTH` (640) and
 * centred, so a screen on a tablet or a wide window reads as a column
 * rather than lines stretched across the display; on a phone the column is
 * the full width and nothing changes. The cap lives here and in
 * `TabScrollView` so that no screen writes it itself. Two elements are
 * needed: a window-wide one that paints the background (with the same
 * colour as the column, so the column's edges do not show), and the
 * `SafeAreaView` column that holds the children and takes the caller's
 * `style` and `edges`, which is the element that held the children before
 * the cap — moving `style` to the outer element would break the callers
 * that lay out their children with it.
 */
export function Screen({
  children,
  edges,
  style,
  wide = false,
  fullWindow = false,
  footer,
}: Props) {
  const { colors } = useTheme();
  const backgroundColor =
    StyleSheet.flatten(style)?.backgroundColor ?? colors.page;
  return (
    <View style={[styles.window, { backgroundColor }]}>
      <SafeAreaView
        style={[
          styles.column,
          !fullWindow && (wide ? wideContentColumn : contentColumn),
          { backgroundColor },
          style,
        ]}
        edges={edges}
      >
        {children}
      </SafeAreaView>
      {footer}
    </View>
  );
}

const styles = StyleSheet.create({
  window: {
    flex: 1,
  },
  column: {
    flex: 1,
  },
});
