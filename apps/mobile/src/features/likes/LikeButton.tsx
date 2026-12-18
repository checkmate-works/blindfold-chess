import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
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
 * Until the first read answers, a skeleton of the button's own shape holds
 * its place, so it never says "Like" and then turns into "Liked", and an
 * empty outlined frame never reads as a broken button.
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
  const liked = like.state?.liked ?? false;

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
 * `LikeToggleButton`. The count is the total only; who liked is never shown:
 * the app shows another member only where that member's own line carries
 * Report and Block (a leaderboard row, a featured problem's author line),
 * and a list of likers has no such line.
 */
export function LikeToggle({
  target,
  testID,
}: {
  target: LikeTarget;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const like = useLike(target);
  if (!like.available) return null;
  const liked = like.state?.liked ?? false;
  const count = like.state?.likeCount;

  return (
    <Pressable
      onPress={like.press}
      disabled={like.pending}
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
      {count !== undefined && (
        <Text
          style={[
            styles.count,
            { color: liked ? colors.like : colors.mutedForeground },
          ]}
        >
          {count}
        </Text>
      )}
    </Pressable>
  );
}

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
});
