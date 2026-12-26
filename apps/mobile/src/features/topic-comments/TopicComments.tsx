import { useCallback, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewInstance,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";

import { hasUsername, viewerAvatarUrl } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import { ListIcon, ListRow, ListSection } from "../../components";
import {
  COMMENT_SIZES,
  CommentSkeleton,
} from "../../components/CommentSkeleton";
import { MemberAvatar } from "../../components/MemberAvatar";
import { MoreButton } from "../../components/MoreButton";
import { LikePill } from "../likes/LikePill";
import { useLikePress } from "../likes/use-like-press";
import { MemberLink } from "../members/MemberLink";
import { memberName } from "../../lib/member-name";
import { formatLocalDate } from "../../lib/format-local-date";
import { useOpenedOnComment } from "../../lib/use-opened-on-comment";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import type { ModeratedPlayer } from "../moderation";
import { PostAttachmentView } from "../post-attachments/PostAttachmentView";
import { visibleComments, type HiddenComments } from "./comment-thread";
import { SpoilerCover } from "./SpoilerCover";
import type { CommentComposeTarget } from "./TopicCommentComposerSheet";
import {
  commentTopicKey,
  fetchTopicComments,
  likeTopicComment,
  type CommentTopic,
  type TopicComment,
} from "./topic-comments-api";

type Props = {
  /** The topic whose comments are listed. */
  topic: CommentTopic;
  /** What the viewer blocked or reported on this screen, taken off at once. */
  hidden: HiddenComments;
  /** Another member's "⋯" was tapped: open `PlayerActionsSheet` for them. */
  onActions: (player: ModeratedPlayer) => void;
  /**
   * "Write a comment", a comment's "Reply" or the viewer's own "⋯" was
   * tapped: open `TopicCommentComposerSheet`.
   */
  onCompose: (target: CommentComposeTarget) => void;
  /**
   * Raised each time a comment was written, edited or deleted here: the
   * list is read again,
   * the rows already drawn staying until the new answer replaces them.
   */
  refreshKey: number;
  /**
   * Whether the viewer may write under this topic now. `false` where the
   * topic's owner closed it to them (a post whose author takes replies from
   * followers only, or from nobody): the row to write and each comment's
   * "Reply" are left out, since the server would refuse either. The
   * viewer's own comments keep their Edit and Delete. Defaults to `true`.
   */
  canWrite?: boolean;
  /**
   * The comment the page was opened on (a notification's), to scroll to and
   * highlight. `undefined` for a page opened for itself.
   */
  focusCommentId?: string;
  /** The page's `useScrollIntoView`, which brings that comment into sight. */
  scrollIntoView: (view: ViewInstance | null) => void;
};

/**
 * Topic Comments (トピックのコメント): the comments of one topic, with a row
 * to write one and, on each comment, its like and a "Reply". The comments
 * under an announcement are one user; every other topic the app comes to
 * show (a square, an opening, a chunk, …) draws the same list.
 *
 * @description
 * A screen draws it inside its scrolling body, and `TopicCommentOverlays`
 * outside it, both fed by `useTopicCommentsController`.
 *
 * The comments are other members' text, and follow the three rules of every
 * place the app shows other members:
 *
 * - Only a signed-in member with a username sees them. Anyone else could
 *   neither report nor block a commenter, so the section is not drawn and
 *   the comments are not even asked for; the page above stays public.
 * - They are read through an endpoint that leaves out the members either
 *   side has blocked and the comments the viewer has reported, and sends
 *   only text that passed its content check. They are read again whenever
 *   the screen regains the focus, and never kept on the device, so a block
 *   or a deletion made elsewhere shows at the next look.
 * - Every other member's comment has its own "⋯", which opens the shared
 *   `PlayerActionsSheet`: the report names the comment, the block its
 *   author. A block takes all the author's comments off at once and its
 *   Undo puts them back; a report takes the comment off at once. Either
 *   takes the replies under a top-level comment with it.
 *
 * The body is drawn as plain text, exactly as written, in a `Text` that
 * follows the system text size: no Markdown and no link detection. An
 * address a member wrote must not become something to tap, which would turn
 * comments into a way to send players to spam, phishing or payment outside
 * the app. Of the member a row draws the display name (or the username) and
 * the checked avatar, and nothing else. Of a comment's attachments it draws
 * a position and a game (`PostAttachmentView`), which the server validated;
 * for anything else it says only that there is one to see on the web.
 *
 * The viewer's own comment says "You" beside the account's own avatar. It
 * comes back at once, before the text check other members' apps wait for,
 * and says "In review" until the check has passed it. Its "⋯" opens the
 * composer sheet with Edit and Delete instead of Report and Block.
 *
 * A comment its author marked as containing the solution (a puzzle's only)
 * is drawn covered, text and attachments both, until it is tapped; the cover
 * is back the next time the page opens.
 *
 * Replies are two levels deep, as on the web: a reply to a reply stays in
 * the same thread, under its top-level comment.
 *
 * The heart likes at once and is put right by the server's answer; a
 * failure puts it back and says so. The like's route has no toggle, so the
 * press says which way it goes, away from the heart that was drawn.
 *
 * The row to write stands above the list so it is in reach before a long
 * thread. Once a comment is stored, changed or deleted the list is read
 * again, the rows already drawn staying meanwhile. While the list first
 * loads it holds its room with two skeleton rows of a comment's shape; a
 * failure is one line, as is an empty list.
 *
 * A notification about a comment opens the page with `focusCommentId`: once
 * the list has arrived with that comment in it, the comment scrolls into
 * sight and is tinted for a moment (`useOpenedOnComment`). When it is not in
 * the list (deleted, not through the text check yet, its author blocked)
 * the page stays at its top.
 */
export function TopicComments({
  topic,
  hidden,
  onActions,
  onCompose,
  refreshKey,
  canWrite = true,
  focusCommentId,
  scrollIntoView,
}: Props) {
  const { t } = useTranslation();
  const auth = useAuth();
  const mayMeetMembers = hasUsername(auth);
  const viewerId = auth.status === "signedIn" ? auth.account?.userId : null;
  const selfAvatarUrl = viewerAvatarUrl(auth);
  const topicKey = commentTopicKey(topic);
  const { path, query } = topic;

  // What was asked for and its answer; an answer for another topic,
  // language or account is not this list's. A re-read after a comment was
  // written (`refreshKey`) is the same request, so the rows stay meanwhile.
  const request = mayMeetMembers ? `${topicKey}|${viewerId ?? ""}` : null;
  const [answer, setAnswer] = useState<{
    request: string;
    comments: TopicComment[] | "failed";
  } | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (request === null) return;
      let active = true;
      void fetchTopicComments({ path, query }).then((comments) => {
        if (active) setAnswer({ request, comments });
      });
      return () => {
        active = false;
      };
      // refreshKey: read again after a comment was written here.
    }, [request, path, query, refreshKey]),
  );

  const pressLike = useLikePress();
  const like = (comment: TopicComment) =>
    pressLike(
      comment,
      (want) => likeTopicComment(topic, comment.id, want),
      (liked, likeCount) =>
        setAnswer((prev) =>
          prev && Array.isArray(prev.comments)
            ? {
                ...prev,
                comments: prev.comments.map((c) =>
                  c.id === comment.id ? { ...c, liked, likeCount } : c,
                ),
              }
            : prev,
        ),
    );

  const comments =
    request !== null && answer?.request === request ? answer.comments : null;
  const visible =
    comments === null || comments === "failed"
      ? null
      : visibleComments(comments, hidden);
  const { focusedId, revealOnce } = useOpenedOnComment(focusCommentId, visible);

  if (request === null) return null;

  const rows =
    comments === null ? (
      [0, 1].map((i) => (
        <View key={i} style={styles.comment}>
          <CommentSkeleton index={i} />
        </View>
      ))
    ) : visible === null ? (
      <ListRow
        title={t("topicComments.loadFailed")}
        testID="topic-comments-failed"
      />
    ) : visible.length === 0 ? (
      <ListRow title={t("topicComments.empty")} testID="topic-comments-empty" />
    ) : (
      visible.map((comment) => (
        <CommentRow
          key={comment.id}
          comment={comment}
          selfName={t("leaderboard.you")}
          selfAvatarUrl={selfAvatarUrl}
          onActions={onActions}
          onCompose={onCompose}
          onLike={like}
          canReply={canWrite}
          onFocusedLayout={
            comment.id === focusedId
              ? (row) => revealOnce(row, scrollIntoView)
              : undefined
          }
        />
      ))
    );

  return (
    <View style={styles.section}>
      <ListSection title={t("topicComments.title")}>
        {canWrite ? (
          <ListRow
            title={t("topicComments.write")}
            leading={<ListIcon ionicon="chatbubble-ellipses" />}
            accessory="none"
            onPress={() => onCompose({ kind: "comment" })}
            testID="topic-comments-write"
          />
        ) : null}
        {rows}
      </ListSection>
    </View>
  );
}

function CommentRow({
  comment,
  selfName,
  selfAvatarUrl,
  onActions,
  onCompose,
  onLike,
  canReply,
  onFocusedLayout,
}: {
  comment: TopicComment;
  selfName: string;
  selfAvatarUrl: string | null | undefined;
  onActions: (player: ModeratedPlayer) => void;
  onCompose: (target: CommentComposeTarget) => void;
  onLike: (comment: TopicComment) => void;
  canReply: boolean;
  /**
   * Given while this is the highlighted comment: its row was laid out, so it
   * can be scrolled into sight.
   */
  onFocusedLayout?: (row: ViewInstance | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const rowRef = useRef<ViewInstance>(null);
  const [revealed, setRevealed] = useState(false);
  const author = comment.author;
  const name = author ? memberName(author) : selfName;
  const avatarUrl = author ? author.avatarUrl : selfAvatarUrl;
  const date = formatLocalDate(comment.createdAt, i18n.language);
  const inReview = comment.self && !comment.checked;
  const meta = [
    date,
    comment.edited ? t("topicComments.edited") : null,
    inReview ? t("topicComments.inReview") : null,
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");
  const testID = `topic-comment-${comment.id}`;

  return (
    <View
      ref={rowRef}
      style={[
        styles.comment,
        comment.threadId !== null && styles.replyIndent,
        onFocusedLayout && { backgroundColor: colors.infoSoft },
      ]}
      onLayout={
        onFocusedLayout ? () => onFocusedLayout(rowRef.current) : undefined
      }
      testID={`topic-comment-${comment.id}`}
    >
      <View style={styles.header}>
        <MemberLink
          username={author ? author.username : null}
          name={name}
          accessibilityLabel={`${name}, ${meta}`}
          style={styles.author}
          testID={`topic-comment-${comment.id}-author`}
        >
          <MemberAvatar
            key={avatarUrl ?? ""}
            url={avatarUrl}
            size={COMMENT_SIZES.avatar}
            testID={`topic-comment-${comment.id}-avatar`}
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
        <MoreButton
          onPress={() =>
            author
              ? onActions({
                  userId: author.userId,
                  name,
                  // The report names the comment, so its body reaches the
                  // moderators as the evidence; Block is on its author.
                  reportTarget: {
                    targetType: "topic_post",
                    targetId: comment.id,
                  },
                })
              : onCompose({ kind: "own", comment })
          }
          accessibilityLabel={
            author
              ? t("leaderboard.actionsFor", { name })
              : t("topicComments.ownActions")
          }
          testID={`${testID}-actions`}
        />
      </View>
      {comment.spoiler && !revealed ? (
        <SpoilerCover
          onReveal={() => setRevealed(true)}
          testID={`${testID}-spoiler`}
        />
      ) : (
        <>
          {/* Plain text on purpose: no Markdown, no link detection. */}
          <Text style={[styles.body, { color: colors.foreground }]}>
            {comment.body}
          </Text>
          {comment.attachments ? (
            <PostAttachmentView
              attachments={comment.attachments}
              testID={`${testID}-attachment`}
            />
          ) : null}
        </>
      )}
      {/* Side by side, each a full touch target by its own size and apart by
          the gap: no hitSlop reaches into a neighbour. */}
      <View style={styles.actions}>
        <LikePill
          liked={comment.liked}
          likeCount={comment.likeCount}
          onPress={() => onLike(comment)}
          testID={`${testID}-like`}
          style={styles.action}
          countStyle={styles.count}
        />
        {canReply ? (
          <Pressable
            onPress={() =>
              onCompose({
                kind: "reply",
                replyTo: {
                  threadId: comment.threadId ?? comment.id,
                  commentId: comment.id,
                },
                name,
              })
            }
            accessibilityRole="button"
            accessibilityLabel={t("topicComments.replyTo", { name })}
            testID={`${testID}-reply`}
            style={({ pressed }) => [
              styles.action,
              { backgroundColor: pressed ? colors.muted : "transparent" },
            ]}
          >
            <Ionicons
              name="arrow-undo-outline"
              size={18}
              color={colors.linkPrimary}
            />
            <Text style={[styles.actionLabel, { color: colors.linkPrimary }]}>
              {t("topicComments.reply")}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: spacing.lg,
    gap: spacing.lg,
  },
  comment: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  // A reply sits under its comment, set in by about an avatar's width.
  replyIndent: {
    paddingLeft: spacing.md + spacing.xl,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
  },
  // The avatar, name and date: one button that opens the author's profile.
  author: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
    borderRadius: borderRadius.md,
  },
  // Shrinks before the "⋯" does: a long name wraps onto a second line.
  meta: {
    flexGrow: 1,
    flexShrink: 1,
  },
  name: {
    fontSize: fontSize.md,
    lineHeight: COMMENT_SIZES.nameLine,
    fontWeight: fontWeight.medium,
  },
  date: {
    fontSize: fontSize.sm,
    lineHeight: COMMENT_SIZES.dateLine,
  },
  body: {
    fontSize: fontSize.md,
    lineHeight: COMMENT_SIZES.bodyLine,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginLeft: -spacing.sm,
  },
  // The heart with its count, and "Reply": each grown to the minimum
  // target by padding rather than by a fixed height.
  action: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    minHeight: touchTarget.actionSize,
    minWidth: touchTarget.actionSize,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.md,
  },
  actionLabel: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  count: {
    fontVariant: ["tabular-nums"],
  },
});
