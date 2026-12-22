import { StyleSheet, View } from "react-native";

import { spacing, touchTarget } from "../theme";
import { SkeletonBlock, SkeletonText } from "./Skeleton";

/**
 * A comment's sizes, the same under an announcement and under a published
 * game: the same member, drawn alike. The skeleton reads them too, so the list
 * does not move when the comments arrive.
 */
export const COMMENT_SIZES = {
  avatar: 32,
  nameLine: 20,
  dateLine: 18,
  bodyLine: 22,
} as const;

/** The name and body bars' widths of the placeholder rows, one per row. */
const WIDTHS = [
  ["40%", "88%"],
  ["30%", "64%"],
] as const;

/**
 * The inside of a comment while the list loads: avatar, name, date and two
 * lines of text. The caller puts it in its own comment row, with whatever its
 * comments have under the text.
 */
export function CommentSkeleton({ index }: { index: number }) {
  const [nameWidth, bodyWidth] = WIDTHS[index % WIDTHS.length] ?? WIDTHS[0];
  return (
    <>
      <View style={styles.header}>
        <SkeletonBlock
          width={COMMENT_SIZES.avatar}
          height={COMMENT_SIZES.avatar}
          radius={COMMENT_SIZES.avatar / 2}
        />
        <View style={styles.meta}>
          <SkeletonText width={nameWidth} lineHeight={COMMENT_SIZES.nameLine} />
          <SkeletonText width={80} lineHeight={COMMENT_SIZES.dateLine} />
        </View>
      </View>
      <SkeletonText width="100%" lineHeight={COMMENT_SIZES.bodyLine} />
      <SkeletonText width={bodyWidth} lineHeight={COMMENT_SIZES.bodyLine} />
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
  },
  meta: {
    flexGrow: 1,
    flexShrink: 1,
  },
});
