import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import { useTranslation } from "react-i18next";

import { SkeletonBlock } from "../../components/Skeleton";
import {
  borderRadius,
  controlLabel,
  controlSize,
  fontSize,
  spacing,
  useTheme,
} from "../../theme";
import type { LikeTarget } from "./likes-api";
import { useLike } from "./use-like";

/**
 * The full-width like on a result screen — the web's `ResultLikeCta`: a
 * stronger ask than a small heart, right above the footer's buttons where
 * the player's attention is once they finish. Content the player liked
 * before shows "Liked" from the start instead of leaving the button out,
 * so solving it again says the like is still there; a press takes it back.
 * Until a signed-in player's own like is read, a skeleton of the button's own
 * shape holds its place, so it never says "Like" and then turns into
 * "Liked", and an empty outlined frame never reads as a broken button.
 * Signed out there is nothing to wait for: it says "Like" at once.
 */
export function ResultLikeButton({
  target,
  label,
  likedLabel,
  testID,
}: {
  target: LikeTarget;
  /** "Like this puzzle". */
  label: string;
  /** "Liked". */
  likedLabel: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  const like = useLike(target);

  if (!like.available) return null;
  if (like.loading) {
    return <ResultLikeSkeleton label={label} likedLabel={likedLabel} />;
  }
  const liked = like.liked;

  return (
    <Pressable
      onPress={like.press}
      disabled={like.pending}
      accessibilityRole="button"
      accessibilityLabel={liked ? likedLabel : label}
      accessibilityState={{ selected: liked, busy: like.pending }}
      testID={testID}
      style={({ pressed }) => [
        styles.result,
        {
          borderColor: colors.like,
          backgroundColor: liked || pressed ? colors.likeTint : colors.card,
        },
      ]}
    >
      <View style={styles.resultContent}>
        <Ionicons
          name={liked ? "heart" : "heart-outline"}
          size={20}
          color={colors.like}
        />
        <Text style={[styles.resultLabel, { color: colors.like }]}>
          {liked ? likedLabel : label}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * `ResultLikeButton` while its state loads: the button's own box, border
 * included, sized by the longer of its two labels laid out unseen, so it
 * keeps the room the button takes at any text size and the button arrives
 * in place. Screen readers skip it until the button is there.
 */
function ResultLikeSkeleton({
  label,
  likedLabel,
}: {
  label: string;
  likedLabel: string;
}) {
  const longer = likedLabel.length > label.length ? likedLabel : label;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SkeletonBlock
        height="100%"
        radius={borderRadius.button}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.result, styles.skeletonFrame]}>
        <View style={[styles.resultContent, styles.hidden]}>
          <Ionicons name="heart-outline" size={20} />
          <Text style={styles.resultLabel}>{longer}</Text>
        </View>
      </View>
    </View>
  );
}

/**
 * The heart with its count under a piece of content — the web's
 * `LikeToggleButton`. The count is the total only; who liked is never shown.
 * Every place the app shows another member has to lead to Report and Block,
 * on their profile or on what they wrote, and a like needs no such place:
 * the number is all it has to say.
 *
 * The count comes with the content's page, so it is there from the first
 * frame. A signed-in player's own like is read apart; until it answers the
 * heart is empty in the muted colour and takes no press (which would flip a
 * like the player cannot see yet), and screen readers skip it. Only the
 * heart's fill can change when it answers; nothing moves. When the page
 * brought no count (an older server), a skeleton holds the count's place
 * until the read brings it. The pill itself is always drawn rather than a
 * skeleton of it: it is a small control beside content that is already
 * there, where a pulsing block would only draw the eye.
 */
export function LikeToggle({
  target,
  likeCount,
  testID,
}: {
  target: LikeTarget;
  /**
   * The count the content's page came with (`MobileLikeCount`); undefined
   * from an older server, and the like's own read brings it.
   */
  likeCount?: number;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const like = useLike(target, likeCount);
  if (!like.available) return null;
  const { liked, count } = like;
  const countColor = liked ? colors.like : colors.mutedForeground;

  return (
    <Pressable
      onPress={like.press}
      disabled={like.pending || like.loading}
      accessibilityElementsHidden={like.loading}
      importantForAccessibility={like.loading ? "no-hide-descendants" : "auto"}
      accessibilityRole="button"
      accessibilityLabel={
        count === undefined
          ? t(liked ? "likes.unlike" : "likes.like")
          : t(liked ? "likes.unlikeWithCount" : "likes.likeWithCount", {
              count,
            })
      }
      accessibilityState={{ selected: liked, busy: like.pending }}
      testID={testID}
      style={({ pressed }) => [
        styles.toggle,
        {
          borderColor: colors.panelBorder,
          backgroundColor: liked || pressed ? colors.likeTint : colors.card,
        },
      ]}
    >
      <Ionicons
        name={liked ? "heart" : "heart-outline"}
        size={20}
        color={liked ? colors.like : colors.mutedForeground}
      />
      <View style={styles.countSlot}>
        {count === undefined && like.countLoading ? (
          <>
            <Text style={[styles.count, styles.hidden]}>{COUNT_ROOM}</Text>
            <SkeletonBlock
              height="60%"
              radius={borderRadius.sm}
              style={styles.countSkeleton}
            />
          </>
        ) : (
          <>
            <Text style={[styles.count, styles.countSizer]}>{COUNT_ROOM}</Text>
            {count !== undefined && (
              <Text style={[styles.count, { color: countColor }]}>{count}</Text>
            )}
          </>
        )}
      </View>
    </Pressable>
  );
}

/**
 * The digits `LikeToggle`'s count always has room for, laid out unseen in
 * the count's own style so the room follows the system text size: a skeleton
 * fills it while a count still loads, and a count of up to two digits then
 * arrives without widening the pill, as does a like changing it (`tabular-nums` makes every digit
 * as wide as "0"). A longer count still widens it; a featured problem or an
 * announcement rarely gets that many, and reserving more would leave a gap
 * after the usual one-digit count.
 */
const COUNT_ROOM = "00";

const styles = StyleSheet.create({
  result: {
    ...controlSize.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.button,
  },
  resultContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  resultLabel: {
    ...controlLabel,
  },
  hidden: {
    opacity: 0,
  },
  // The button's border width without its colour, so the skeleton is
  // exactly the button's size.
  skeletonFrame: {
    borderColor: "transparent",
  },
  toggle: {
    ...controlSize.sm,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    borderWidth: 1,
    borderRadius: 999,
  },
  count: {
    fontSize: fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
  // As wide as the widest of its lines, the count centred in it: a
  // one-digit count lands in the middle of the skeleton it replaces and the
  // spare half digit is split either side of it, not left as a gap at the
  // pill's end.
  countSlot: {
    alignItems: "center",
  },
  // COUNT_ROOM with no height: it gives the slot its width and nothing else.
  countSizer: {
    height: 0,
    opacity: 0,
  },
  // A bar the height of the digits' glyphs, centred in the count's line.
  countSkeleton: {
    position: "absolute",
    top: "20%",
    left: 0,
    right: 0,
  },
});
