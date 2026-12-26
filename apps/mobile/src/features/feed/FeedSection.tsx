import { Children, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { ListRow } from "../../components";
import { useTheme } from "../../theme";
import { useLikePress } from "../likes/use-like-press";
import { LoadMoreRow } from "../topics/LoadMoreRow";
import type { TopicPostsController } from "../topics/TopicPostsList";
import {
  likeOf,
  sendLikeOf,
  type FeedItem,
  type LikedFeedItem,
} from "./feed-item-like";
import { FeedRow } from "./FeedRow";
import { FeedRowSkeleton } from "./FeedRowSkeleton";
import type { UseFeed } from "./use-feed";

/** Placeholder items while the timeline first loads. */
const SKELETON_ITEMS = 5;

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
 * Home Timeline (タイムライン): what members posted, shared and achieved,
 * newest first, which is the whole of a member's home.
 *
 * @description
 * For members only: a player who is signed out, has no username yet or is
 * suspended can neither report nor block, and every screen that shows other
 * members is closed to them. Home then draws the announcements in its place
 * and no offer to sign up over it, because the card above
 * (`RecordCtaCard`) already makes that offer.
 *
 * The items run from edge to edge with a line between them, in no panel and
 * under no title: the tab's header names the screen, and there is nothing
 * else on it to tell the timeline from.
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
  const { state } = feed;
  const pressLike = useLikePress();
  const like = (item: LikedFeedItem) => {
    const { liked, likeCount } = likeOf(item);
    pressLike(
      { id: item.id, liked, likeCount },
      (want) => sendLikeOf(item, want),
      (nowLiked, count) => feed.setLike(item.id, nowLiked, count),
    );
  };

  if (state.status === "signUp") return null;
  if (state.status === "loading") {
    return (
      <Timeline>
        {Array.from({ length: SKELETON_ITEMS }, (_, i) => (
          <FeedRowSkeleton key={i} index={i} />
        ))}
      </Timeline>
    );
  }
  if (state.status === "failed") {
    return (
      <Timeline>
        <ListRow
          title={t("feed.loadFailed")}
          subtitle={t("sharedGames.list.tapToRetry")}
          accessory="none"
          onPress={() => void feed.reload()}
          testID="feed-failed"
        />
      </Timeline>
    );
  }
  const items = visibleFeedItems(state.items, controller);
  return (
    <Timeline>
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
        <LoadMoreRow
          key="more"
          more={state.more}
          onPress={feed.loadMore}
          testID="feed-more"
        />
      ) : null}
    </Timeline>
  );
}

/** The items, a line under each, as wide as the screen's column. */
function Timeline({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return Children.map(children, (child) =>
    child === null ? null : (
      <View style={[styles.item, { borderBottomColor: colors.rowSeparator }]}>
        {child}
      </View>
    ),
  );
}

const styles = StyleSheet.create({
  item: {
    borderBottomWidth: 1,
  },
});
