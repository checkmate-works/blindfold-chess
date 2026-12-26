import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

import { COMMENT_SIZES } from "../../components/CommentSkeleton";
import { MemberAvatar } from "../../components/MemberAvatar";
import { MoreButton } from "../../components/MoreButton";
import { viewerAvatarUrl } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import { memberName } from "../../lib/member-name";
import { formatLocalDate } from "../../lib/format-local-date";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { TimelineActions } from "../feed/TimelineActions";
import { TIMELINE_INDENT, TimelineHead } from "../feed/TimelineHead";
import { LikePill } from "../likes/LikePill";
import { MemberLink } from "../members/MemberLink";
import type { ModeratedPlayer } from "../moderation";
import { PostAttachmentView } from "../post-attachments/PostAttachmentView";
import { OpeningRatingLine } from "./OpeningRating";
import type { TopicPost } from "./topics-api";

/** How many lines of a post's text a list shows; its page shows all. */
const LIST_BODY_LINES = 6;

type Props = {
  post: TopicPost;
  /**
   * Given, the card is a row of a list: the text is cut to a few lines and
   * a press on it, or on the reply count, opens the post's page. Left out,
   * the card is that page's head and shows everything.
   */
  onOpen?: () => void;
  onLike: (post: TopicPost) => void;
  /**
   * Names the square or the opening above the text: on in a list that mixes
   * topics (the newest posts, a member's, the liked ones).
   */
  showTopic?: boolean;
  /** Off on a member's own list, where every row has the same author. */
  showAuthor?: boolean;
} & (InTimeline | InList);

/**
 * In the home timeline's shape: the head every item there has, and the rest
 * beside the avatar's column. It has no "⋯", as no item there has one: the
 * post's own page does, one press away, and the head opens the author's
 * profile. A list or a page of posts must pass the two instead, so that none
 * can be drawn without a way to report by leaving a prop out.
 */
type InTimeline = {
  readonly timeline: {
    /**
     * The author's name as the timeline's other items give it, the viewer's
     * own included, where a list of posts says "You".
     */
    readonly name: string;
    /** Draws the square or the opening under the text, given its name. */
    readonly topic: (label: string) => ReactNode;
  };
  onActions?: undefined;
  onOwn?: undefined;
};

type InList = {
  readonly timeline?: undefined;
  /** Another member's "⋯": Report (naming the post) and Block. */
  onActions: (player: ModeratedPlayer) => void;
  /** The viewer's own "⋯": Edit and Delete. */
  onOwn: (post: TopicPost) => void;
};

/**
 * Topic Post (トピックの投稿): one post under a square or an opening, as a
 * row of a list and as the head of its own page.
 *
 * @description
 * What it draws of another member is what a comment draws (`TopicComments`):
 * the display name or username and the checked avatar, which open the
 * profile; the text, plain and exactly as written, with no Markdown and no
 * link detection, so an address a member wrote is never something to tap;
 * and of the attachments only a validated position and game
 * (`PostAttachmentView`). Under an opening it adds the author's two ratings,
 * which are numbers from 1 to 5 and no text.
 *
 * Every other member's post has its own "⋯" here, in a list of posts too: the
 * row shows what the member wrote, so the report can name the post and take
 * it off the screen at once, and Block is on its author. Only the home
 * timeline draws it without one ({@link InTimeline}). The viewer's own post
 * says "You", shows "In review" until the text check has passed it, and its
 * "⋯" leads to Edit and Delete.
 *
 * The heart likes at once (`useTopicPostsController`); the reply count is
 * the server's for everyone, so it can differ by a few from the replies the
 * viewer is shown.
 */
export function TopicPostCard({
  post,
  onOpen,
  onActions,
  onOwn,
  onLike,
  showTopic = false,
  showAuthor = true,
  timeline,
}: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const author = post.author;
  const name = author ? memberName(author) : t("leaderboard.you");
  const avatarUrl = author ? author.avatarUrl : viewerAvatarUrl(auth);
  const inReview = post.self && !post.checked;
  const marks = [
    post.edited ? t("topicComments.edited") : null,
    inReview ? t("topicComments.inReview") : null,
  ].filter((part): part is string => part !== null);
  const meta = [formatLocalDate(post.createdAt, i18n.language), ...marks].join(
    " · ",
  );
  const topicLabel =
    post.topicKind === "squares"
      ? t("topics.squareTopic", { square: post.topicKey })
      : (post.topicName ?? post.topicKey);
  const testID = `topic-post-${post.id}`;
  const more = timeline ? null : (
    <MoreButton
      onPress={() =>
        author
          ? onActions({
              userId: author.userId,
              name,
              // The report names the post, so its text reaches the
              // moderators as the evidence; Block is on its author.
              reportTarget: { targetType: "topic_post", targetId: post.id },
            })
          : onOwn(post)
      }
      accessibilityLabel={
        author
          ? t("leaderboard.actionsFor", { name })
          : t("topics.post.ownActions")
      }
      testID={`${testID}-actions`}
    />
  );

  const text = (
    <View style={styles.text}>
      {showTopic ? (
        <Text
          style={[styles.topic, { color: colors.mutedForeground }]}
          testID={`${testID}-topic`}
        >
          {topicLabel}
        </Text>
      ) : null}
      {post.rating ? <OpeningRatingLine rating={post.rating} /> : null}
      {post.body !== "" ? (
        // Plain text on purpose: no Markdown, no link detection.
        <Text
          style={[styles.body, { color: colors.foreground }]}
          numberOfLines={onOpen ? LIST_BODY_LINES : undefined}
          selectable={!onOpen}
        >
          {post.body}
        </Text>
      ) : null}
    </View>
  );

  const body = onOpen ? (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityHint={t("topics.post.open")}
      testID={`${testID}-open`}
      style={({ pressed }) => [
        styles.open,
        pressed && { backgroundColor: colors.muted },
      ]}
    >
      {text}
    </Pressable>
  ) : (
    text
  );
  const attachments = post.attachments ? (
    <PostAttachmentView
      attachments={post.attachments}
      testID={`${testID}-attachment`}
    />
  ) : null;

  if (timeline) {
    return (
      <View testID={testID}>
        <View style={styles.header}>
          <TimelineHead
            username={author ? author.username : null}
            name={timeline.name}
            avatarUrl={avatarUrl}
            createdAt={post.createdAt}
            detail={[t("feed.actions.topicPost"), ...marks].join(" · ")}
            testID={`${testID}-author`}
            detailTestID={inReview ? `${testID}-in-review` : undefined}
          />
        </View>
        <View style={styles.beside}>
          {body}
          <View style={styles.underText}>
            {timeline.topic(topicLabel)}
            {attachments}
          </View>
          <TimelineActions
            heart={{
              liked: post.liked,
              likeCount: post.likeCount,
              onPress: () => onLike(post),
              testID: `${testID}-like`,
            }}
            comments={
              onOpen && {
                count: post.replyCount,
                accessibilityLabel: t("topics.post.replies", {
                  count: post.replyCount,
                }),
                onPress: onOpen,
                testID: `${testID}-replies`,
              }
            }
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.card} testID={testID}>
      <View style={styles.header}>
        {showAuthor ? (
          <MemberLink
            username={author ? author.username : null}
            name={name}
            accessibilityLabel={`${name}, ${meta}`}
            style={styles.author}
            testID={`${testID}-author`}
          >
            <MemberAvatar
              key={avatarUrl ?? ""}
              url={avatarUrl}
              size={COMMENT_SIZES.avatar}
            />
            <View style={styles.meta}>
              <Text
                style={[styles.name, { color: colors.foreground }]}
                numberOfLines={2}
              >
                {name}
              </Text>
              <Text
                style={[styles.date, { color: colors.mutedForeground }]}
                testID={inReview ? `${testID}-in-review` : undefined}
              >
                {meta}
              </Text>
            </View>
          </MemberLink>
        ) : (
          <Text
            style={[
              styles.date,
              styles.author,
              { color: colors.mutedForeground },
            ]}
            testID={inReview ? `${testID}-in-review` : undefined}
          >
            {meta}
          </Text>
        )}
        {more}
      </View>
      {body}
      {attachments}
      {/* Side by side, each a full touch target by its own size and apart by
          the gap: no hitSlop reaches into a neighbour. */}
      <View style={styles.actions}>
        <LikePill
          liked={post.liked}
          likeCount={post.likeCount}
          onPress={() => onLike(post)}
          testID={`${testID}-like`}
          style={styles.action}
          countStyle={styles.count}
        />
        <Pressable
          onPress={onOpen}
          disabled={!onOpen}
          accessibilityRole={onOpen ? "button" : "text"}
          accessibilityLabel={t("topics.post.replies", {
            count: post.replyCount,
          })}
          testID={`${testID}-replies`}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: pressed ? colors.muted : "transparent" },
          ]}
        >
          <Ionicons
            name="chatbubble-outline"
            size={18}
            color={colors.mutedForeground}
          />
          <Text style={[styles.count, { color: colors.mutedForeground }]}>
            {post.replyCount}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  author: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
  },
  meta: {
    flex: 1,
  },
  name: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    lineHeight: COMMENT_SIZES.nameLine,
  },
  date: {
    fontSize: fontSize.sm,
    lineHeight: COMMENT_SIZES.dateLine,
  },
  beside: {
    paddingLeft: TIMELINE_INDENT,
  },
  underText: {
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  open: {
    borderRadius: borderRadius.md,
    minHeight: touchTarget.actionSize,
    justifyContent: "center",
  },
  text: {
    gap: spacing.xs,
  },
  topic: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    lineHeight: 18,
  },
  body: {
    fontSize: fontSize.md,
    lineHeight: COMMENT_SIZES.bodyLine,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: touchTarget.actionSize,
    minWidth: touchTarget.actionSize,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.full,
  },
  count: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    fontVariant: ["tabular-nums"],
  },
});
