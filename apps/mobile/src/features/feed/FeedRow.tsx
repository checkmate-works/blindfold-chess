import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { playSettingsToThumbnailDisplay } from "@blindfold-chess/features/game-record";
import { truncateContent } from "@blindfold-chess/features/utils";
import { isMedalRank } from "@blindfold-chess/icons";

import { useAuth } from "../../auth/use-auth";
import { MedalMark } from "../../components/ToneMarks";
import { formatTimelineAge } from "../../lib/format-timeline-age";
import { memberName } from "../../lib/member-name";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../theme";
import { boardTitle } from "../leaderboard/leaderboard-route";
import { problemPage } from "../problem-detail/problem-page";
import { OpeningRatingLine } from "../topics/OpeningRating";
import { ActivityAuthor, ActivityCard } from "./ActivityCard";
import {
  ArticleThumbnail,
  LeaderboardThumbnail,
  MemberJoinedThumbnail,
  PositionThumbnail,
  SquareThumbnail,
} from "./ActivityThumbnail";
import {
  isLikable,
  likeOf,
  type FeedItem,
  type LikedFeedItem,
} from "./feed-item-like";
import { TimelineActions } from "./TimelineActions";

/** Ranks below the podium that still get a mark after the sentence. */
const LAST_NUMBERED_RANK = 10;

/** What a card shows between its author and its footer, and what it opens. */
type Content = {
  /** Null for a position the server did not send. */
  readonly thumbnail: ReactNode;
  readonly lines: ReactNode;
  /** The lines in words, for the button that opens the card. */
  readonly spoken: readonly string[];
  /** The page of what the item is about; null when there is none to open. */
  readonly open: Href | null;
  /** What the test IDs of the card's own parts start with. */
  readonly testID: string;
  readonly openTestID: string;
  /** Whether only the viewer is sent the content yet. */
  readonly inReview?: boolean;
  /** Absent where it takes no comments, or the server sent no count. */
  readonly commentCount?: number;
  /** What a screen reader calls the comments. */
  readonly commentsLabel?: string;
};

/** What the member did, in the timeline's words. */
function Action({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <Text style={[styles.action, { color: colors.foreground }]}>
      {children}
    </Text>
  );
}

/** The name of a square, an opening or a leaderboard, on a grey chip. */
function Badge({ label }: { label: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: colors.muted }]}>
      <Text style={[styles.badgeLabel, { color: colors.mutedForeground }]}>
        {label}
      </Text>
    </View>
  );
}

function Title({ children, lines = 1 }: { children: string; lines?: number }) {
  const { colors } = useTheme();
  return (
    <Text
      style={[styles.title, { color: colors.foreground }]}
      numberOfLines={lines}
    >
      {children}
    </Text>
  );
}

/**
 * The rank reached, after the sentence: a medal for the podium, the plain
 * number in a small tile for 4th to 10th, nothing below.
 */
function RankMark({ rank }: { rank: number }) {
  const { colors } = useTheme();
  if (isMedalRank(rank)) return <MedalMark rank={rank} size={18} />;
  if (rank > LAST_NUMBERED_RANK) return null;
  return (
    <View style={[styles.rank, { backgroundColor: colors.muted }]}>
      <Text style={[styles.badgeLabel, { color: colors.mutedForeground }]}>
        {rank}
      </Text>
    </View>
  );
}

/** A post's text: three lines of it, and "Show more" when it was cut short. */
function PostText({ body, showMore }: { body: string; showMore: string }) {
  const { colors } = useTheme();
  const preview = truncateContent(body);
  return (
    <>
      {/* Plain text on purpose: no Markdown, no link detection. */}
      <Text
        style={[styles.postText, { color: colors.foreground }]}
        numberOfLines={3}
      >
        {preview}
      </Text>
      {preview === body ? null : (
        <Text style={[styles.text, { color: colors.linkPrimary }]}>
          {showMore}
        </Text>
      )}
    </>
  );
}

function Excerpt({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <Text
      style={[styles.action, { color: colors.mutedForeground }]}
      numberOfLines={2}
    >
      {children}
    </Text>
  );
}

function contentOf(t: TFunction, item: FeedItem): Content {
  switch (item.kind) {
    case "topicPost": {
      const { post, openingFen } = item;
      const isSquare = post.topicKind === "squares";
      const topic = isSquare
        ? post.topicKey
        : (post.topicName ?? post.topicKey);
      const testID = `topic-post-${post.id}`;
      return {
        thumbnail: isSquare ? (
          <SquareThumbnail square={post.topicKey} />
        ) : openingFen === undefined ? null : (
          // From Black's side when Black is the one who chose the opening:
          // White is then to move, since Black's move completed it.
          <PositionThumbnail
            fen={openingFen}
            flipped={openingFen.split(" ")[1] === "w"}
          />
        ),
        lines: (
          <>
            <Badge label={topic} />
            {post.rating ? <OpeningRatingLine rating={post.rating} /> : null}
            {post.body === "" ? null : (
              <PostText body={post.body} showMore={t("feed.showMore")} />
            )}
          </>
        ),
        spoken: [t("feed.actions.topicPost"), topic, post.body],
        open: {
          pathname: "/topics/posts/[postId]",
          params: {
            postId: post.id,
            kind: post.topicKind,
            key: post.topicKey,
          },
        },
        testID,
        openTestID: `${testID}-open`,
        inReview: post.self && !post.checked,
        commentCount: post.replyCount,
        commentsLabel: t("topics.post.replies", { count: post.replyCount }),
      };
    }
    case "sharedGame": {
      const { game, finalFen, playSettings } = item;
      const action = t("feed.actions.sharedGame");
      return {
        thumbnail:
          finalFen === undefined ? null : (
            <PositionThumbnail
              fen={finalFen}
              flipped={game.playerColor === "black"}
              display={playSettingsToThumbnailDisplay(
                playSettings,
                game.playerColor,
              )}
            />
          ),
        lines: (
          <>
            <Action>{action}</Action>
            <Title>{game.title}</Title>
          </>
        ),
        spoken: [action, game.title],
        open: { pathname: "/play/shared/[id]", params: { id: game.id } },
        testID: `feed-${item.id}`,
        openTestID: `feed-game-${game.id}`,
        inReview: game.self && !game.checked,
        commentCount: game.commentCount,
      };
    }
    case "chunk": {
      const { chunk, event, commentCount } = item;
      const action =
        event === "created"
          ? t("feed.actions.chunkCreated")
          : t("feed.actions.chunkPublished");
      return {
        thumbnail: (
          <PositionThumbnail
            fen={chunk.representativeFen}
            annotations={chunk.annotations}
          />
        ),
        lines: (
          <>
            <Action>{action}</Action>
            <Title>{chunk.title}</Title>
          </>
        ),
        spoken: [action, chunk.title],
        open: {
          pathname: "/chunks/[slug]",
          params: { slug: chunk.slug, title: chunk.title },
        },
        testID: `feed-${item.id}`,
        openTestID: `feed-chunk-${chunk.slug}`,
        inReview: chunk.self && !chunk.checked,
        commentCount,
      };
    }
    case "problem": {
      const { id, title, fen, commentCount } = item.problem;
      const action = t("feed.actions.problem");
      return {
        thumbnail: <PositionThumbnail fen={fen} />,
        // Without its title, as on the web: "Back-rank mate" would give the
        // solution away beside the position.
        lines: <Action>{action}</Action>,
        spoken: [action],
        open: problemPage(item.problemType, id, title),
        testID: `feed-${item.id}`,
        openTestID: `feed-problem-${id}`,
        commentCount,
      };
    }
    case "article": {
      const { slug, title, excerpt, self, checked } = item.article;
      const action = t("feed.actions.article");
      return {
        thumbnail: <ArticleThumbnail />,
        lines: (
          <>
            <Action>{action}</Action>
            <Title lines={2}>{title}</Title>
            {excerpt ? <Excerpt>{excerpt}</Excerpt> : null}
          </>
        ),
        spoken: [action, title, excerpt ?? ""],
        open: { pathname: "/articles/[slug]", params: { slug, title } },
        testID: `feed-${item.id}`,
        openTestID: `feed-article-${slug}`,
        inReview: self && !checked,
      };
    }
    case "rankUpdate": {
      const { module, leaderboardKey, rank, previousRank } = item;
      const board = boardTitle(t, module, leaderboardKey);
      const isNew = previousRank === null;
      const action = isNew
        ? t("feed.actions.rankEntered")
        : t("feed.actions.rankImproved");
      return {
        thumbnail: (
          <LeaderboardThumbnail module={module} boardKey={leaderboardKey} />
        ),
        lines: (
          <>
            <Badge label={board} />
            <View style={styles.rankLine}>
              <Action>{action}</Action>
              <RankMark rank={rank} />
            </View>
          </>
        ),
        spoken: [
          board,
          action,
          isNew
            ? t("feed.rank", { rank })
            : t("feed.rankChange", { previous: previousRank, rank }),
        ],
        open: {
          pathname: "/leaderboard/[module]/[key]",
          params: { module, key: leaderboardKey },
        },
        testID: `feed-${item.id}`,
        openTestID: `feed-${item.id}-board`,
      };
    }
    case "memberJoined": {
      const action = t("feed.actions.joined");
      const username = item.self ? null : (item.actor?.username ?? null);
      return {
        thumbnail: <MemberJoinedThumbnail />,
        lines: <Action>{action}</Action>,
        spoken: [action],
        // The viewer's own profile is the mypage tab, not a page to open.
        open:
          username === null
            ? null
            : { pathname: "/members/[username]", params: { username } },
        testID: `feed-${item.id}`,
        openTestID: `feed-${item.id}-open`,
      };
    }
  }
}

/**
 * One item of the home timeline, drawn as the web's home feed draws it
 * (`FeedCard` there): the board or an icon at the leading edge, and beside it
 * the member, how long ago, what they did, and the heart and the comments
 * under a line.
 *
 * @description
 * This is the one screen that takes the web's look and not only its content.
 * A member reads the same timeline in both, a feed's card is not a web idiom
 * that is out of place on a phone, and every item has one shape, so the boards
 * line up at the edge and can be told apart while scrolling. What stays the
 * app's own is what a finger or a screen reader needs (`ActivityCard`,
 * `TimelineActions`), and "In review" on what only the viewer sees yet.
 *
 * The whole card opens the page of what it is about; the name opens the
 * member. A post's square or opening is a chip and not a button, since the
 * post's page leads on to it. What a card leaves out (a game's result, a
 * post's attachments) is on that page too.
 *
 * An article has no heart: the timeline is not sent its likes. It is liked on
 * its page.
 *
 * No item has a "⋯". Report and Block are one tap away, where the app has them
 * for the same content elsewhere: a post, a game, a chunk and an article have
 * theirs on the page the item opens, where the report names it, and the name
 * opens the member's profile, which has it for the member. The app stores ask
 * for a way to report and to block, not for one on every line.
 */
export function FeedRow({
  item,
  onLike,
}: {
  item: FeedItem;
  /** The heart of an item was pressed. */
  onLike: (item: LikedFeedItem) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const { account } = useAuth();

  const name = item.actor
    ? memberName(item.actor)
    : (account?.username ?? t("leaderboard.you"));
  const content = contentOf(t, item);
  const { open, testID, commentCount } = content;
  const onOpen = open === null ? undefined : () => router.push(open);
  const time = [
    formatTimelineAge(t, item.createdAt),
    ...(content.inReview ? [t("topicComments.inReview")] : []),
  ].join(" · ");

  return (
    <ActivityCard
      thumbnail={content.thumbnail}
      author={
        <ActivityAuthor
          username={item.self ? null : (item.actor?.username ?? null)}
          name={name}
          avatarUrl={item.self ? account?.avatarUrl : item.actor?.avatarUrl}
          testID={`${testID}-author`}
        />
      }
      footer={
        isLikable(item) ? (
          <TimelineActions
            heart={{
              ...likeOf(item),
              onPress: () => onLike(item),
              testID: `${testID}-like`,
            }}
            comments={
              commentCount === undefined || onOpen === undefined
                ? undefined
                : {
                    count: commentCount,
                    accessibilityLabel:
                      content.commentsLabel ??
                      t("sharedGames.list.comments", { count: commentCount }),
                    onPress: onOpen,
                    testID: `${testID}-comments`,
                  }
            }
          />
        ) : null
      }
      onPress={onOpen}
      accessibilityLabel={[name, ...content.spoken, time]
        .filter((part) => part !== "")
        .join(", ")}
      testID={testID}
      openTestID={content.openTestID}
    >
      <Text style={[styles.time, { color: colors.mutedForeground }]}>
        {time}
      </Text>
      {content.lines}
    </ActivityCard>
  );
}

const styles = StyleSheet.create({
  time: {
    fontSize: fontSize.xs,
    lineHeight: 16,
  },
  text: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  action: {
    flexShrink: 1,
    marginTop: spacing.xs,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  title: {
    marginTop: spacing.xs,
    fontSize: fontSize.md,
    lineHeight: 24,
    fontWeight: fontWeight.medium,
  },
  postText: {
    marginTop: 12,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
  },
  badgeLabel: {
    fontSize: fontSize.xs,
    lineHeight: 16,
    fontWeight: fontWeight.semibold,
    fontVariant: ["tabular-nums"],
  },
  rankLine: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.xs,
  },
  rank: {
    minWidth: 20,
    minHeight: 20,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
    borderRadius: borderRadius.sm,
  },
});
