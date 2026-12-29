import { StyleSheet, View } from "react-native";

import {
  STATIC_BOARD_RADIUS,
  SkeletonBlock,
  SkeletonText,
} from "../../components";
import { touchTarget } from "../../theme";
import {
  ACTIVITY_AVATAR,
  ACTIVITY_THUMBNAIL,
  ActivityCard,
} from "./ActivityCard";

/** The name bar's width of the placeholder items, one per item. */
const NAME_WIDTHS = [120, 88, 104] as const;

/**
 * A timeline item's shape while the timeline first loads: the frame of the
 * item itself with bars in it, so the two cannot come to differ.
 */
export function FeedRowSkeleton({
  index,
  showAuthor = true,
}: {
  index: number;
  /** `false` where the items are drawn without their author. */
  showAuthor?: boolean;
}) {
  return (
    <View
      testID="feed-skeleton"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <ActivityCard
        thumbnail={
          <SkeletonBlock
            width={ACTIVITY_THUMBNAIL}
            height={ACTIVITY_THUMBNAIL}
            radius={STATIC_BOARD_RADIUS}
          />
        }
        author={
          showAuthor ? (
            <View style={styles.author}>
              <SkeletonBlock
                width={ACTIVITY_AVATAR}
                height={ACTIVITY_AVATAR}
                radius={ACTIVITY_AVATAR / 2}
              />
              <SkeletonText
                width={
                  NAME_WIDTHS[index % NAME_WIDTHS.length] ?? NAME_WIDTHS[0]
                }
                lineHeight={24}
              />
            </View>
          ) : undefined
        }
        footer={
          <View style={styles.footer}>
            <SkeletonBlock width={64} height={16} />
          </View>
        }
      >
        <SkeletonText width={56} lineHeight={16} />
        <SkeletonText width={160} lineHeight={24} />
      </ActivityCard>
    </View>
  );
}

const styles = StyleSheet.create({
  author: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: touchTarget.actionSize,
  },
  footer: {
    justifyContent: "center",
    minHeight: touchTarget.actionSize,
  },
});
