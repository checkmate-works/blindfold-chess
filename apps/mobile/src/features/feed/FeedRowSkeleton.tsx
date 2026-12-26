import { StyleSheet, View } from "react-native";

import { SkeletonBlock, SkeletonText } from "../../components";
import { borderRadius, spacing } from "../../theme";
import { TIMELINE_AVATAR, TIMELINE_INDENT } from "./TimelineHead";

/** The name bar's width of the placeholder items, one per item. */
const NAME_WIDTHS = [120, 88, 104] as const;

/** A timeline item's shape while the timeline first loads. */
export function FeedRowSkeleton({ index }: { index: number }) {
  return (
    <View
      style={styles.row}
      testID="feed-skeleton"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.head}>
        <SkeletonBlock
          width={TIMELINE_AVATAR}
          height={TIMELINE_AVATAR}
          radius={TIMELINE_AVATAR / 2}
        />
        <View>
          <SkeletonText
            width={NAME_WIDTHS[index % NAME_WIDTHS.length] ?? NAME_WIDTHS[0]}
            lineHeight={22}
          />
          <SkeletonText width={160} lineHeight={20} />
        </View>
      </View>
      <View style={styles.body}>
        <SkeletonBlock width="100%" height={98} radius={borderRadius.lg} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: 12,
    gap: spacing.xs,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  body: {
    paddingLeft: TIMELINE_INDENT,
  },
});
