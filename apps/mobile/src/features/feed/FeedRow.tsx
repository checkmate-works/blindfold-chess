import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { memberName } from "../../lib/member-name";
import { spacing, useTheme } from "../../theme";
import { playedMoveCount } from "../ai-game/lib/start-params";
import { chunkStatusLabel } from "../chunks/ChunkRow";
import { SideMark } from "../game-history/SideMark";
import { boardTitle } from "../leaderboard/leaderboard-route";
import { sharedGameOpponent } from "../shared-games/SharedGameRow";
import { TopicPostCard } from "../topics/TopicPostCard";
import type { TopicPostsController } from "../topics/TopicPostsList";
import {
  isLikable,
  likeOf,
  type FeedItem,
  type LikedFeedItem,
} from "./feed-item-like";
import { TimelineActions, TimelineHeart } from "./TimelineActions";
import { TimelineCard } from "./TimelineCard";
import { TIMELINE_INDENT, TimelineHead } from "./TimelineHead";

type EventItem = Exclude<FeedItem, { kind: "topicPost" }>;

/** What the member did, in the timeline's words. */
function actionText(t: TFunction, item: EventItem): string {
  switch (item.kind) {
    case "sharedGame":
      return t("feed.actions.sharedGame");
    case "problem":
      return t("feed.actions.problem");
    case "chunk":
      return item.event === "created"
        ? t("feed.actions.chunkCreated")
        : t("feed.actions.chunkPublished");
    case "article":
      return t("feed.actions.article");
    case "rankUpdate":
      return item.previousRank === null
        ? t("feed.actions.rankEntered")
        : t("feed.actions.rankImproved");
    case "memberJoined":
      return t("feed.actions.joined");
  }
}

/** Whether only the viewer is sent the item's content yet. */
function isInReview(item: EventItem): boolean {
  switch (item.kind) {
    case "sharedGame":
      return item.game.self && !item.game.checked;
    case "chunk":
      return item.chunk.self && !item.chunk.checked;
    case "article":
      return item.article.self && !item.article.checked;
    default:
      return false;
  }
}

/**
 * What the item is about, as a card that opens it. An arrival has none: it
 * is about the member, whom the head already opens.
 */
function FeedContent({ item }: { item: EventItem }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  switch (item.kind) {
    case "sharedGame": {
      const { game } = item;
      // gameHistory.result.{win,loss,draw}, gameHistory.side.{white,black}
      const facts = t("sharedGames.list.rowFacts", {
        result: t(`gameHistory.result.${game.result}`),
        opponent: sharedGameOpponent(t, game),
        moves: playedMoveCount({
          total: game.moveCount,
          setupPlies: game.setupPlies,
        }),
      });
      const lines = [game.description, facts, game.openingName].filter(
        (line): line is string => Boolean(line),
      );
      return (
        <TimelineCard
          icon={<SideMark side={game.playerColor} />}
          title={game.title}
          lines={lines}
          accessibilityLabel={[
            game.title,
            ...lines,
            t(`gameHistory.side.${game.playerColor}`),
          ].join(", ")}
          onPress={() =>
            router.push({
              pathname: "/play/shared/[id]",
              params: { id: game.id },
            })
          }
          testID={`feed-game-${game.id}`}
        />
      );
    }
    case "chunk": {
      const { slug, title, representativeFen, status } = item.chunk;
      return (
        <TimelineCard
          fen={representativeFen}
          title={title}
          lines={[chunkStatusLabel(t, status)]}
          onPress={() =>
            router.push({ pathname: "/chunks/[slug]", params: { slug, title } })
          }
          testID={`feed-chunk-${slug}`}
        />
      );
    }
    case "article": {
      const { slug, title, excerpt } = item.article;
      return (
        <TimelineCard
          title={title}
          lines={excerpt ? [excerpt] : []}
          onPress={() =>
            router.push({
              pathname: "/articles/[slug]",
              params: { slug, title },
            })
          }
          testID={`feed-article-${slug}`}
        />
      );
    }
    case "problem": {
      const { id, title, fen } = item.problem;
      return (
        <TimelineCard
          fen={fen}
          title={title}
          onPress={() =>
            router.push({
              pathname:
                item.problemType === "puzzle"
                  ? "/practice/puzzle/[id]"
                  : "/practice/position-memory/[id]",
              params: { id, title },
            })
          }
          testID={`feed-problem-${id}`}
        />
      );
    }
    case "rankUpdate": {
      const { module, leaderboardKey, rank, previousRank } = item;
      const standing =
        previousRank === null
          ? t("feed.rank", { rank })
          : t("feed.rankChange", { previous: previousRank, rank });
      return (
        <TimelineCard
          icon={
            <Ionicons
              name="trophy-outline"
              size={18}
              color={colors.mutedForeground}
            />
          }
          title={`${boardTitle(t, module, leaderboardKey)} · ${standing}`}
          onPress={() =>
            router.push({
              pathname: "/leaderboard/[module]/[key]",
              params: { module, key: leaderboardKey },
            })
          }
          testID={`feed-${item.id}-board`}
        />
      );
    }
    case "memberJoined":
      return null;
  }
}

type Props = {
  item: FeedItem;
  /** Opens a post's "⋯": Report and Block, or the viewer's Edit and Delete. */
  controller: Pick<TopicPostsController, "openActions" | "compose">;
  /** The heart of an item was pressed. */
  onLike: (item: LikedFeedItem) => void;
};

/**
 * One item of the home timeline: who, when and what they did, the content
 * under it, and the heart.
 *
 * @description
 * The shape is a social timeline's (X, Bluesky): avatars alone in the left
 * column, everything else in one column beside them, no panel around the
 * items. The content is a bordered card, as those apps draw a link, because
 * most items here are something a member made elsewhere in the app and not a
 * text written for the timeline. It is not the row its own list uses: a
 * list's rows are compared with each other, while an item here is met alone
 * and needs its board large enough to be recognised.
 *
 * A post under a square or an opening is a text, so it has no card:
 * `TopicPostCard` draws it whole, in this same shape.
 *
 * A rank update and an arrival are by far the most frequent items, so they
 * stay small: the heart is in the head's line instead of a line of its own.
 * At the size of a post they would bury what members wrote.
 *
 * A problem and an article have no heart: the timeline is not sent their
 * likes. They are liked on their pages.
 *
 * Report and Block are one tap away from every item, where the app has them
 * for the same content elsewhere: a topic post has its own "⋯", which names
 * the post; a game, a chunk and an article have it on the page the card
 * opens; and the head opens the member's profile, which has it for the
 * member. A "⋯" on every item would only repeat those.
 *
 * What can be pressed is a button of its own, never one inside another, so a
 * screen reader reaches each: the head, the card, the heart, the comments.
 */
export function FeedRow({ item, controller, onLike }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const { account } = useAuth();

  const name = item.actor
    ? memberName(item.actor)
    : (account?.username ?? t("leaderboard.you"));

  if (item.kind === "topicPost") {
    const { post } = item;
    return (
      <View style={styles.row}>
        <TopicPostCard
          post={post}
          timeline={{ name }}
          showTopic
          onOpen={() =>
            router.push({
              pathname: "/topics/posts/[postId]",
              params: {
                postId: post.id,
                kind: post.topicKind,
                key: post.topicKey,
              },
            })
          }
          onActions={controller.openActions}
          onOwn={(own) => controller.compose({ kind: "own", post: own })}
          onLike={() => onLike(item)}
        />
      </View>
    );
  }

  const isEvent = item.kind === "rankUpdate" || item.kind === "memberJoined";
  const heart = isLikable(item)
    ? {
        ...likeOf(item),
        onPress: () => onLike(item),
        testID: `feed-${item.id}-like`,
      }
    : null;
  let actions: ReactNode = null;
  if (heart && !isEvent) {
    const game = item.kind === "sharedGame" ? item.game : null;
    actions = (
      <TimelineActions
        heart={heart}
        comments={
          // A server from before comments sends no count.
          game?.commentCount === undefined
            ? undefined
            : {
                count: game.commentCount,
                accessibilityLabel: t("sharedGames.list.comments", {
                  count: game.commentCount,
                }),
                onPress: () =>
                  router.push({
                    pathname: "/play/shared/[id]",
                    params: { id: game.id },
                  }),
                testID: `feed-${item.id}-comments`,
              }
        }
      />
    );
  }
  return (
    <View style={styles.row} testID={`feed-${item.id}`}>
      <View style={styles.head}>
        <TimelineHead
          username={item.self ? null : (item.actor?.username ?? null)}
          name={name}
          avatarUrl={item.self ? account?.avatarUrl : item.actor?.avatarUrl}
          createdAt={item.createdAt}
          detail={
            isInReview(item)
              ? `${actionText(t, item)} · ${t("topicComments.inReview")}`
              : actionText(t, item)
          }
          testID={`feed-${item.id}-actor`}
        />
        {heart && isEvent ? <TimelineHeart {...heart} /> : null}
      </View>
      {item.kind === "memberJoined" ? null : (
        <View style={[styles.body, actions === null && styles.bodyLast]}>
          <FeedContent item={item} />
          {actions}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  body: {
    paddingLeft: TIMELINE_INDENT,
    paddingTop: spacing.xs,
  },
  // The room the line of buttons would leave under the card.
  bodyLast: {
    paddingBottom: spacing.sm,
  },
});
