import type { ReactNode, Ref } from "react";
import { ScrollView, StyleSheet } from "react-native";
import type { ScrollViewInstance, StyleProp, ViewStyle } from "react-native";

import { contentColumn, wideContentColumn } from "../layout";
import { spacing } from "../theme";

type Props = {
  children: ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** The scroll view, for a screen that scrolls it (a help spotlight's target). */
  ref?: Ref<ScrollViewInstance>;
  /**
   * The tab holds a collection laid out in columns (`CollectionGrid`): its
   * column grows to `WIDE_CONTENT_MAX_WIDTH` (960), as `Screen`'s does.
   */
  wide?: boolean;
};

/**
 * The scroll view of a tab's entry screen.
 *
 * `contentInsetAdjustmentBehavior="automatic"` lets iOS inset the content
 * by the native header above and the tab bar below — the bar floats over
 * the content (translucent on iOS 18, Liquid Glass on iOS 26), so a plain
 * scroll view would end with its last row behind it. Android lays the
 * content out above its opaque bar, so the prop is a no-op there.
 *
 * The scroll view spans the window, so it scrolls from anywhere on it and
 * its indicator sits at the window's edge; its content is the column of
 * `contentColumn`, capped at `CONTENT_MAX_WIDTH` (640) and centred, so a
 * tab on a tablet or a wide window reads as a column. On a phone the
 * column is the full width and nothing changes.
 */
export function TabScrollView({
  children,
  contentContainerStyle,
  ref,
  wide = false,
}: Props) {
  return (
    <ScrollView
      ref={ref}
      contentInsetAdjustmentBehavior="automatic"
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        wide ? wideContentColumn : contentColumn,
        contentContainerStyle,
      ]}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.md,
    paddingTop: 20,
    paddingBottom: spacing.xxl,
    gap: spacing.xl,
  },
});
