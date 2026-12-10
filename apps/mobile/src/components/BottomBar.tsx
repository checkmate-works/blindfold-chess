import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { StyleProp, TextStyle, ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { contentColumn, useContentColumnMargin } from "../layout";
import { useTheme, spacing, fontSize } from "../theme";

/**
 * The bar's padding above its content, and below it on a device without a
 * home indicator.
 */
const BAR_PADDING = spacing.md;

type BottomBarProps = {
  children: ReactNode;
  /** Lays out the content: `gap`, `flexDirection: "row"` and the like. */
  style?: StyleProp<ViewStyle>;
};

/**
 * The actions pinned under a screen's scrolling content: a card-coloured
 * bar with a rule on top that runs down to the screen's bottom edge.
 *
 * The bar pads the home indicator's inset itself, in its own colour, with
 * max(inset, 16pt) under the content. The gap under the buttons is
 * deliberate: the bottom inset is where the system's swipe-up-to-home
 * gesture starts, so a button laid over it would compete with that gesture
 * for the same touches. Only the bar's colour runs into the inset, so the
 * bar still reads as reaching the bottom edge; on a device without a home
 * indicator the inset is 0 and the 16pt keeps the buttons off the edge.
 * The screen around it must therefore leave the bottom edge out of its
 * safe area (`<Screen edges={[...]}>` without `"bottom"`). Padded by the
 * screen instead, the inset showed as a strip of page grey under a white
 * bar, and the bar's own padding under the buttons came on top of it.
 *
 * **In a wide window the band reaches the window's sides.** A screen's
 * content sits in a column (640 at most, centred), and a bar that ended
 * with the column showed on a tablet as a box 640 points across with the
 * page on either side of it. The bar is therefore two elements: the band,
 * which paints the colour and the rule and reaches out of the column by the
 * margin the window leaves on each side of it, and inside it the content,
 * kept to the column, so the buttons stay as wide as what is above them.
 * On a phone the column is the window and nothing changes. The margin is
 * worked out for the 640 column: in a wider column (`Screen`'s `wide`) the
 * band reaches past the window's edge, where it is not seen. In a pane
 * (the controls beside a session's board) the bar stays inside the pane.
 * It is for a screen's column only: inside anything narrower that is not a
 * pane (a sheet) the band would reach out of it.
 */
export function BottomBar({ children, style }: BottomBarProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reach = useContentColumnMargin();
  return (
    <View
      style={[
        styles.band,
        {
          backgroundColor: colors.card,
          borderTopColor: colors.panelBorder,
          paddingBottom: Math.max(insets.bottom, BAR_PADDING),
          marginHorizontal: -reach,
        },
      ]}
    >
      <View style={[contentColumn, styles.content, style]}>{children}</View>
    </View>
  );
}

type BottomBarCaptionProps = {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  accessibilityLabel?: string;
};

/**
 * The one small grey line some bars carry above their buttons: the setup
 * screen's challenge rules, a guide's page count, training's "Are you
 * ready?". Kept in one place so every bar's line has the same size, colour
 * and gap to the buttons — a caption styled per screen came out larger and
 * darker than the rest and made its bar look laid out differently.
 */
export function BottomBarCaption({
  children,
  style,
  accessibilityLabel,
}: BottomBarCaptionProps) {
  const { colors } = useTheme();
  return (
    <Text
      style={[styles.caption, { color: colors.mutedForeground }, style]}
      accessibilityLabel={accessibilityLabel}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  caption: {
    marginBottom: spacing.sm,
    fontSize: fontSize.xs,
    textAlign: "center",
  },
  band: {
    borderTopWidth: 1,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: BAR_PADDING,
  },
});
