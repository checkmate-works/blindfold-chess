import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { BoardThumb, ListRow } from "../../components";
import { COMMENT_SIZES } from "../../components/CommentSkeleton";
import { MemberAvatar } from "../../components/MemberAvatar";
import { memberName } from "../../lib/member-name";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { formatAnnouncementDate } from "../announcements/announcements-api";
import { MemberArticleRow } from "../articles/ArticleRow";
import { ChunkRow } from "../chunks/ChunkRow";
import { boardTitle } from "../leaderboard/leaderboard-route";
import { MemberLink } from "../members/MemberLink";
import { SharedGameRow } from "../shared-games/SharedGameRow";
import { TopicPostCard } from "../topics/TopicPostCard";
import type { TopicPostsController } from "../topics/TopicPostsList";
import type { FeedItem, LikableFeedItem } from "./feed-api";

type TopicPostItem = Extract<FeedItem, { kind: "topicPost" }>;
type EventItem = Exclude<FeedItem, TopicPostItem>;
type ContentItem = Exclude<EventItem, LikableFeedItem>;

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

/** The name the row shows, the viewer's own included. */
function useActorName(item: EventItem): string {
  const { t } = useTranslation();
  const { account } = useAuth();
  if (item.actor) return memberName(item.actor);
  return account?.username ?? t("leaderboard.you");
}

/**
 * The row's head: the avatar and the name, which open the profile, or are
 * only drawn on the viewer's own item. `detail` goes under the name, inside
 * the same button.
 */
function ActorLine({ item, detail }: { item: EventItem; detail?: string }) {
  const { colors } = useTheme();
  const { account } = useAuth();
  const name = useActorName(item);
  const avatarUrl = item.self ? account?.avatarUrl : item.actor?.avatarUrl;
  return (
    <MemberLink
      username={item.self ? null : (item.actor?.username ?? null)}
      name={name}
      accessibilityLabel={detail === undefined ? name : `${name}, ${detail}`}
      style={styles.actor}
      testID={`feed-${item.id}-actor`}
    >
      {/* Keyed by the URL so that a new picture gets another try after an
          earlier one failed to load. */}
      <MemberAvatar
        key={avatarUrl ?? ""}
        url={avatarUrl}
        size={COMMENT_SIZES.avatar}
      />
      <View style={styles.names}>
        <Text
          style={[styles.name, { color: colors.foreground }]}
          numberOfLines={2}
        >
          {name}
        </Text>
        {detail === undefined ? null : (
          <Text style={[styles.detail, { color: colors.mutedForeground }]}>
            {detail}
          </Text>
        )}
      </View>
    </MemberLink>
  );
}

/** The content of an item that has a page of its own, as its lists draw it. */
function FeedContent({ item }: { item: ContentItem }) {
  const router = useRouter();
  switch (item.kind) {
    case "sharedGame":
      return <SharedGameRow game={item.game} showAuthor={false} />;
    case "chunk":
      return <ChunkRow chunk={item.chunk} showAuthor={false} />;
    case "article":
      return <MemberArticleRow article={item.article} />;
    case "problem": {
      const { id, title, fen } = item.problem;
      return (
        <ListRow
          leading={<BoardThumb fen={fen} />}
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
  }
}

/** The heart of a rank update or an arrival, as a topic post draws its own. */
function LikeHeart({
  item,
  onPress,
}: {
  item: LikableFeedItem;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const tint = item.liked ? colors.like : colors.mutedForeground;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t(
        item.liked ? "likes.unlikeWithCount" : "likes.likeWithCount",
        { count: item.likeCount },
      )}
      accessibilityState={{ selected: item.liked }}
      testID={`feed-${item.id}-like`}
      style={({ pressed }) => [
        styles.like,
        {
          backgroundColor:
            item.liked || pressed ? colors.likeTint : "transparent",
        },
      ]}
    >
      <Ionicons
        name={item.liked ? "heart" : "heart-outline"}
        size={18}
        color={tint}
      />
      <Text style={[styles.likeCount, { color: tint }]}>{item.likeCount}</Text>
    </Pressable>
  );
}

/**
 * The sentence of a rank update or an arrival, which stands where another
 * item has its content: a rank update's opens the board, an arrival's the
 * member's profile. On the viewer's own arrival it opens nothing, as their
 * name does not.
 */
function EventSentence({
  item,
  sentence,
}: {
  item: LikableFeedItem;
  sentence: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const name = useActorName(item);
  const testID = `feed-${item.id}-sentence`;

  let place: string | null = null;
  let open: (() => void) | null = null;
  if (item.kind === "rankUpdate") {
    const { module, leaderboardKey, rank, previousRank } = item;
    const standing =
      previousRank === null
        ? t("feed.rank", { rank })
        : t("feed.rankChange", { previous: previousRank, rank });
    place = `${boardTitle(t, module, leaderboardKey)} · ${standing}`;
    open = () =>
      router.push({
        pathname: "/leaderboard/[module]/[key]",
        params: { module, key: leaderboardKey },
      });
  } else if (!item.self && item.actor) {
    const { username } = item.actor;
    open = () =>
      router.push({ pathname: "/members/[username]", params: { username } });
  }

  const label = [name, sentence, place].filter(Boolean).join(", ");
  const texts = (
    <>
      <Text style={[styles.detail, { color: colors.mutedForeground }]}>
        {sentence}
      </Text>
      {place === null ? null : (
        <Text style={[styles.place, { color: colors.foreground }]}>
          {place}
        </Text>
      )}
    </>
  );
  if (open === null) {
    return (
      <View
        style={styles.sentence}
        accessible
        accessibilityLabel={label}
        testID={testID}
      >
        {texts}
      </View>
    );
  }
  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={({ pressed }) => [
        styles.sentence,
        pressed && { backgroundColor: colors.muted },
      ]}
    >
      {texts}
    </Pressable>
  );
}

type Props = {
  item: FeedItem;
  /** Opens a post's "⋯": Report and Block, or the viewer's Edit and Delete. */
  controller: Pick<TopicPostsController, "openActions" | "compose">;
  /** The heart of a topic post, a rank update or an arrival was pressed. */
  onLike: (item: TopicPostItem | LikableFeedItem) => void;
};

/**
 * One item of the home timeline: who, what they did and when, and under it
 * what it is about.
 *
 * @description
 * The content is drawn by the row its own list uses (a game, a chunk, an
 * article, a problem), without its author, who is in the head. The web's
 * feed cards are not copied: in the app the same game should look the same
 * on home as on the play tab. A post under a square or an opening is the one
 * kind drawn without the head, since `TopicPostCard` has its own.
 *
 * A rank update and an arrival have no content, only a sentence and a heart
 * beside the name. They are by far the most frequent items, so they stay
 * small: as cards the size of a post they would bury what members wrote.
 * They are liked here because they have no page of their own to be liked on;
 * every other kind is liked on its page.
 *
 * Report and Block are one tap away from every item, where the app has them
 * for the same content elsewhere: a topic post has its own "⋯", which names
 * the post; a game, a chunk and an article have it on the page the row
 * opens; and the name opens the member's profile, which has it for the
 * member. A "⋯" on every row would only repeat those.
 *
 * What can be pressed is a button of its own, never one inside another, so a
 * screen reader reaches each: the name (which reads what was done along with
 * it, where that opens nothing itself), the content or the sentence, and the
 * heart. The whole item is one element, so that `ListSection` draws its
 * separators between items and not between a head and its content.
 */
export function FeedRow({ item, controller, onLike }: Props) {
  const { t, i18n } = useTranslation();
  const router = useRouter();

  if (item.kind === "topicPost") {
    const { post } = item;
    return (
      <TopicPostCard
        post={post}
        showTopic
        showAuthor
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
    );
  }

  const sentence = `${actionText(t, item)} · ${formatAnnouncementDate(
    item.createdAt,
    i18n.language,
  )}`;
  let head: ReactNode;
  let body: ReactNode;
  if (item.kind === "rankUpdate" || item.kind === "memberJoined") {
    head = (
      <>
        <ActorLine item={item} />
        <LikeHeart item={item} onPress={() => onLike(item)} />
      </>
    );
    body = <EventSentence item={item} sentence={sentence} />;
  } else {
    head = <ActorLine item={item} detail={sentence} />;
    body = <FeedContent item={item} />;
  }
  return (
    <View testID={`feed-${item.id}`}>
      <View style={styles.head}>{head}</View>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  // The side padding of `ListRow` and `SharedGameRow`, so the head starts
  // where the content under it does.
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  actor: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
    borderRadius: borderRadius.md,
  },
  names: {
    flex: 1,
  },
  name: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    lineHeight: COMMENT_SIZES.nameLine,
  },
  detail: {
    fontSize: fontSize.sm,
    lineHeight: COMMENT_SIZES.dateLine,
  },
  sentence: {
    minHeight: touchTarget.actionSize,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  place: {
    fontSize: fontSize.md,
    lineHeight: COMMENT_SIZES.nameLine,
    fontWeight: fontWeight.medium,
  },
  like: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    minHeight: touchTarget.actionSize,
    minWidth: touchTarget.actionSize,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.full,
  },
  likeCount: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    fontVariant: ["tabular-nums"],
  },
});
