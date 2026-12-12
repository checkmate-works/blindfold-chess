import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useContentWidth } from "../../layout";
import { fontWeight, spacing, useTheme } from "../../theme";

/** The frame's line. It draws a phone's bezel, so it is thicker than a panel's 1px border. */
const BEZEL = 3;

/** The frame's corner (a phone's). */
const CORNER = 32;

/**
 * A phone's outline holding a shrunken sample of one of the app's screens,
 * under an introduction slide's text.
 *
 * @description
 * The frame's bottom edge is never seen: the frame runs past the bottom of
 * its slot, which clips it, so the screen reads as carrying on downwards.
 * All four sides are drawn with the same line and the bottom one pushed out
 * of the slot, rather than giving the bottom a 0 width: where sides of
 * different widths meet, the top corners' line breaks.
 *
 * The contents are laid out at the width a real screen's content column
 * has on this device (the window's width on a phone) and then scaled to
 * the frame's inner width. Laid out at the frame's width instead, parts
 * would wrap as on a narrower phone and the sample would not look like the
 * screen it stands for. The scale is a `transform` about the top left, which
 * leaves the layout size alone, so the frame clips what hangs over.
 *
 * The slot's width is worked out by the slide and passed in (`width`),
 * rather than measured here with `onLayout`: the contents cannot be drawn
 * until the scale is known, and a frame waiting on a measurement stays
 * empty for a frame or more on every slide.
 *
 * The sample is a picture drawn with made-up values, so it takes no touches
 * and is hidden from screen readers; the slide's heading and text say what
 * it shows.
 *
 * @param title - The sampled screen's header title, as a tab's stack draws
 *   it (left-aligned, 22pt). Left out for a screen without a header.
 * @param width - The frame's outer width, line included.
 */
export function DeviceFrame({
  title,
  width,
  children,
}: {
  readonly title?: string;
  readonly width: number;
  readonly children: ReactNode;
}) {
  const { colors } = useTheme();
  const columnWidth = useContentWidth();
  const innerWidth = width - 2 * BEZEL;
  const scale =
    innerWidth > 0 && columnWidth > 0 ? innerWidth / columnWidth : 0;
  return (
    <View
      style={styles.clip}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View
        style={[
          styles.frame,
          { borderColor: colors.foreground, backgroundColor: colors.page },
        ]}
      >
        {scale > 0 && (
          <View
            style={[
              styles.screen,
              { width: columnWidth, transform: [{ scale }] },
            ]}
          >
            <View style={styles.header}>
              {title !== undefined && (
                <Text
                  style={[styles.title, { color: colors.foreground }]}
                  numberOfLines={1}
                >
                  {title}
                </Text>
              )}
            </View>
            <View style={styles.body}>{children}</View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    flex: 1,
    overflow: "hidden",
  },
  frame: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    // The bottom side and corners go out of the slot.
    bottom: -(CORNER + BEZEL),
    borderWidth: BEZEL,
    borderRadius: CORNER,
    overflow: "hidden",
  },
  screen: {
    transformOrigin: "top left",
  },
  header: {
    // Clear of the frame's rounded corners, where a status bar would be.
    paddingTop: 36,
    paddingHorizontal: spacing.md,
  },
  title: {
    fontSize: 22,
    fontWeight: fontWeight.bold,
  },
  body: {
    // A tab's own content padding (`TabScrollView`).
    paddingHorizontal: spacing.md,
    paddingTop: 20,
  },
});
