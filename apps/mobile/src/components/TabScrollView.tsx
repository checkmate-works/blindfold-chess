import type { ReactElement, ReactNode, Ref } from "react";
import { ScrollView, StyleSheet } from "react-native";
import type {
  RefreshControlProps,
  ScrollViewInstance,
  StyleProp,
  ViewStyle,
} from "react-native";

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
  /**
   * Pull to refresh (`usePullToRefresh`), for a tab whose content is other
   * members' and changes while it is open (the home timeline). Left out,
   * the tab does not pull.
   */
  refreshControl?: ReactElement<RefreshControlProps>;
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
 *
 * `refreshControl` goes to the scroll view as it is. It is how a tab that
 * shows a paged list is brought up to date, as the app's other lists are;
 * the list's older pages come from its own "Load more" row rather than from
 * reaching the end, since a plain scroll view keeps every row mounted and an
 * endless one would only get heavier.
 */
export function TabScrollView({
  children,
  contentContainerStyle,
  ref,
  wide = false,
  refreshControl,
}: Props) {
  return (
    <ScrollView
      ref={ref}
      contentInsetAdjustmentBehavior="automatic"
      style={styles.scroll}
      refreshControl={refreshControl}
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
