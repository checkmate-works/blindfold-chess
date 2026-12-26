import type { ComponentProps } from "react";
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
import {
  isLikable,
  likeOf,
  type FeedItem,
  type LikedFeedItem,
} from "./feed-item-like";
import { TimelineActions, TimelineHeart } from "./TimelineActions";
import { TimelineCard } from "./TimelineCard";
import { TIMELINE_INDENT, TimelineHead } from "./TimelineHead";

type PostItem = Extract<FeedItem, { kind: "topicPost" }>;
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
      // The description is left to the game's page: beside the board it made
      // the card twice the board's height.
      const lines = game.openingName ? [facts, game.openingName] : [facts];
      return (
        <TimelineCard
          board={
            item.finalFen === undefined
              ? undefined
              : { fen: item.finalFen, flipped: game.playerColor === "black" }
          }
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
      const { slug, title, representativeFen, annotations, status } =
        item.chunk;
      return (
        <TimelineCard
          board={{ fen: representativeFen, annotations }}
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
          board={{ fen }}
          title={title}
          onPress={() => router.push(problemPage(item))}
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

/**
 * The square or the opening a post is under, as a card that opens it: the
 * square marked on an empty board, or the position the opening reaches, from
 * Black's side when Black is the one who chose it. In that position White is
 * to move, since Black's move completed the opening.
 */
function PostTopic({ item, label }: { item: PostItem; label: string }) {
  const router = useRouter();
  const { id, topicKind, topicKey } = item.post;
  const { openingFen } = item;
  const testID = `topic-post-${id}-topic`;
  if (topicKind === "squares") {
    return (
      <TimelineCard
        board={{ square: topicKey }}
        title={label}
        onPress={() =>
          router.push({
            pathname: "/topics/squares/[square]",
            params: { square: topicKey },
          })
        }
        testID={testID}
      />
    );
  }
  return (
    <TimelineCard
      board={
        openingFen === undefined
          ? undefined
          : { fen: openingFen, flipped: openingFen.split(" ")[1] === "w" }
      }
      title={label}
      onPress={() =>
        router.push({
          pathname: "/topics/openings/[slug]",
          params: { slug: topicKey, name: label },
        })
      }
      testID={testID}
    />
  );
}

/** The page of a problem, which its card and its comments both open. */
function problemPage({
  problemType,
  problem: { id, title },
}: Extract<EventItem, { kind: "problem" }>) {
  return {
    pathname:
      problemType === "puzzle"
        ? ("/practice/puzzle/[id]" as const)
        : ("/practice/position-memory/[id]" as const),
    params: { id, title },
  };
}

type Comments = ComponentProps<typeof TimelineActions>["comments"];

/** The comments of what the item shows, or nothing when the server sent no count. */
function useComments(item: EventItem): Comments {
  const { t } = useTranslation();
  const router = useRouter();
  const comments = (
    count: number | undefined,
    onPress: () => void,
  ): Comments =>
    count === undefined
      ? undefined
      : {
          count,
          accessibilityLabel: t("sharedGames.list.comments", { count }),
          onPress,
          testID: `feed-${item.id}-comments`,
        };
  switch (item.kind) {
    case "sharedGame":
      return comments(item.game.commentCount, () =>
        router.push({
          pathname: "/play/shared/[id]",
          params: { id: item.game.id },
        }),
      );
    case "chunk": {
      const { slug, title } = item.chunk;
      return comments(item.commentCount, () =>
        router.push({ pathname: "/chunks/[slug]", params: { slug, title } }),
      );
    }
    case "problem":
      return comments(item.problem.commentCount, () =>
        router.push(problemPage(item)),
      );
    default:
      return undefined;
  }
}

type Props = {
  item: FeedItem;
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
 * A post under a square or an opening is a text, which `TopicPostCard` draws
 * in this same shape; its card is the square or the opening.
 *
 * A rank update and an arrival are by far the most frequent items, so they
 * stay small: the heart is in the head's line instead of a line of its own.
 * At the size of a post they would bury what members wrote.
 *
 * An article has no heart: the timeline is not sent its likes. It is liked on
 * its page.
 *
 * No item has a "⋯". Report and Block are one tap away, where the app has them
 * for the same content elsewhere: a post, a game, a chunk and an article have
 * theirs on the page the item opens, where the report names it, and the head
 * opens the member's profile, which has it for the member. The app stores ask
 * for a way to report and to block, not for one on every line.
 *
 * What can be pressed is a button of its own, never one inside another, so a
 * screen reader reaches each: the head, the card, the heart, the comments.
 */
export function FeedRow({ item, onLike }: Props) {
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
          timeline={{
            name,
            topic: (label) => <PostTopic item={item} label={label} />,
          }}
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
          onLike={() => onLike(item)}
        />
      </View>
    );
  }

  return <EventRow item={item} name={name} onLike={onLike} />;
}

/** Every item but a post: what the member did, and the card of what it is about. */
function EventRow({
  item,
  name,
  onLike,
}: {
  item: EventItem;
  name: string;
  onLike: Props["onLike"];
}) {
  const { t } = useTranslation();
  const { account } = useAuth();
  const comments = useComments(item);
  const isEvent = item.kind === "rankUpdate" || item.kind === "memberJoined";
  const heart = isLikable(item)
    ? {
        ...likeOf(item),
        onPress: () => onLike(item),
        testID: `feed-${item.id}-like`,
      }
    : null;
  const actions =
    heart && !isEvent ? (
      <TimelineActions heart={heart} comments={comments} />
    ) : null;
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
