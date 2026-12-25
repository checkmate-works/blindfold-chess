import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { ListRow, ListSection } from "../../components";
import { CommentSkeleton } from "../../components/CommentSkeleton";
import { spacing } from "../../theme";
import { showAuthPrompt } from "../account/auth-prompt";
import {
  pressTopicPostLike,
  type TopicPostsController,
} from "../topics/TopicPostsList";
import { FeedRow } from "./FeedRow";
import { likeFeedItem, type FeedItem, type LikableFeedItem } from "./feed-api";
import type { UseFeed } from "./use-feed";

/** Placeholder items while the timeline first loads. */
const SKELETON_ITEMS = 3;

/**
 * The items left once what the viewer blocked or reported on this screen is
 * taken off: every item of a blocked member, whatever its kind, and a
 * reported post.
 */
export function visibleFeedItems(
  items: readonly FeedItem[],
  hidden: Pick<TopicPostsController, "blockedUserIds" | "reportedIds">,
): FeedItem[] {
  return items.filter((item) => {
    if (item.actor && hidden.blockedUserIds.has(item.actor.userId)) {
      return false;
    }
    return item.kind !== "topicPost" || !hidden.reportedIds.has(item.post.id);
  });
}

/**
 * Likes or unlikes a rank update or an arrival at once and puts it right
 * from the server's answer; a failure puts it back and says so, as
 * `pressTopicPostLike` does for a post. Resolves when the server answered.
 */
async function pressFeedItemLike(
  item: LikableFeedItem,
  setLike: UseFeed["setLike"],
  t: TFunction,
  router: ReturnType<typeof useRouter>,
): Promise<void> {
  const want = !item.liked;
  setLike(item.id, want, Math.max(0, item.likeCount + (want ? 1 : -1)));
  const result = await likeFeedItem(item.id, want);
  if (typeof result !== "string") {
    setLike(item.id, result.liked, result.likeCount);
    return;
  }
  setLike(item.id, item.liked, item.likeCount);
  if (result === "signedOut") showAuthPrompt("signedOut", t, router);
  else if (result === "profileRequired") showAuthPrompt("username", t, router);
  else Alert.alert(t("likes.failed"));
}

/**
 * Home Timeline (タイムライン): what members posted, shared and achieved,
 * newest first, as home's last section.
 *
 * @description
 * For members only: a player who is signed out, has no username yet or is
 * suspended can neither report nor block, and every screen that shows other
 * members is closed to them. Home then draws the announcements in its place
 * and no offer to sign up over it, because the card above
 * (`RecordCtaCard`) already makes that offer.
 *
 * Until the first answer it holds its room with rows of an item's shape.
 * A failure with nothing to show is one row that tries again when pressed.
 *
 * Older items come from the last row, "Load more", as in the app's other
 * lists, and the screen adds pull to refresh. They are not read on reaching
 * the end: the section sits in home's scroll view, which keeps every row
 * mounted, so a timeline that grew by itself would only get heavier. The row
 * follows the server's `hasMore` alone. A page may come with few items or
 * none that may be shown and still be followed by another, so "nothing here
 * yet" is said only when there is no more to read.
 *
 * What the viewer blocks or reports goes at once rather than at the next
 * reading. The sheets for that are `TopicPostOverlays`, which the screen
 * draws outside its scroll view, fed by the same `controller`.
 */
export function FeedSection({
  feed,
  controller,
}: {
  feed: UseFeed;
  controller: TopicPostsController;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { state } = feed;
  // The items whose like is on its way: a second press waits for it.
  const [liking, setLiking] = useState<ReadonlySet<string>>(() => new Set());

  const like = (
    item: Extract<FeedItem, { kind: "topicPost" }> | LikableFeedItem,
  ) => {
    if (liking.has(item.id)) return;
    setLiking((ids) => new Set(ids).add(item.id));
    const pressed =
      item.kind === "topicPost"
        ? pressTopicPostLike(
            item.post,
            (_postId, liked, likeCount) =>
              feed.setLike(item.id, liked, likeCount),
            t,
            router,
          )
        : pressFeedItemLike(item, feed.setLike, t, router);
    void pressed.then(() =>
      setLiking((ids) => {
        const next = new Set(ids);
        next.delete(item.id);
        return next;
      }),
    );
  };

  if (state.status === "signUp") return null;
  if (state.status === "loading") {
    return (
      <ListSection title={t("feed.title")}>
        {Array.from({ length: SKELETON_ITEMS }, (_, i) => (
          <View key={i} style={styles.skeleton} testID="feed-skeleton">
            <CommentSkeleton index={i} />
          </View>
        ))}
      </ListSection>
    );
  }
  if (state.status === "failed") {
    return (
      <ListSection title={t("feed.title")}>
        <ListRow
          title={t("feed.loadFailed")}
          subtitle={t("sharedGames.list.tapToRetry")}
          accessory="none"
          onPress={() => void feed.reload()}
          testID="feed-failed"
        />
      </ListSection>
    );
  }
  const items = visibleFeedItems(state.items, controller);
  return (
    <ListSection title={t("feed.title")}>
      {items.length === 0 && !state.hasMore ? (
        <ListRow title={t("feed.empty")} testID="feed-empty" />
      ) : (
        items.map((item) => (
          <FeedRow
            key={item.id}
            item={item}
            controller={controller}
            onLike={like}
          />
        ))
      )}
      {state.hasMore ? (
        <ListRow
          key="more"
          title={
            state.more === "loading"
              ? t("records.loading")
              : state.more === "failed"
                ? t("sharedGames.list.loadMoreFailed")
                : t("sharedGames.list.loadMore")
          }
          accessory="none"
          disabled={state.more === "loading"}
          onPress={feed.loadMore}
          testID="feed-more"
        />
      ) : null}
    </ListSection>
  );
}

const styles = StyleSheet.create({
  // A row's own padding, so the items arrive in the placeholders' place.
  skeleton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
});
