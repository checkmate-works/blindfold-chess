import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { StyleProp, TextStyle, ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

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
 * max(inset, 16pt) under the content — the mahjong-scoring app's footer.
 * The screen around it must therefore leave the bottom edge out of its
 * safe area (`<Screen edges={[...]}>` without `"bottom"`). Padded by the
 * screen instead, the inset showed as a strip of page grey under a white
 * bar, and the bar's own padding under the buttons came on top of it.
 */
export function BottomBar({ children, style }: BottomBarProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.card,
          borderTopColor: colors.panelBorder,
          paddingBottom: Math.max(insets.bottom, BAR_PADDING),
        },
        style,
      ]}
    >
      {children}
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
  bar: {
    paddingHorizontal: spacing.lg,
    paddingTop: BAR_PADDING,
    borderTopWidth: 1,
  },
});
