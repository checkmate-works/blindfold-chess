import { useCallback, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { ListRow, ListSection } from "../../components";
import { MemberAvatar } from "../../components/MemberAvatar";
import { MemberLink } from "../members/MemberLink";
import { SkeletonBlock, SkeletonText } from "../../components/Skeleton";
import { openWebPage } from "../../lib/web-pages";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import type { ModeratedPlayer } from "../moderation";
import {
  fetchAnnouncementComments,
  type AnnouncementComment,
} from "./announcement-comments-api";
import { formatAnnouncementDate } from "./announcements-api";
import { visibleComments, type HiddenComments } from "./comment-thread";

type Props = {
  /** The announcement whose comments are listed. */
  slug: string;
  /** What the viewer blocked or reported on this screen, taken off at once. */
  hidden: HiddenComments;
  /** Another member's "⋯" was tapped: open `PlayerActionsSheet` for them. */
  onActions: (player: ModeratedPlayer) => void;
};

/**
 * Announcement Comments (お知らせのコメント): the comments under an
 * announcement, below its like, read-only, with a row that opens the
 * announcement on the web to write one.
 *
 * @description
 * The comments are the third place the app shows other members, after the
 * challenge leaderboards and a featured problem's author line, and follow
 * the same three rules:
 *
 * - Only a signed-in member with a username sees them. Anyone else could
 *   neither report nor block a commenter, so the section is not drawn and
 *   the comments are not even asked for; the announcement itself stays
 *   public.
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
 * follows the system text size: no Markdown and no link detection, unlike
 * the announcement above it. An address a member wrote must not become
 * something to tap, which would turn comments into a way to send players to
 * spam, phishing or payment outside the app. Of the member a row draws the
 * display name (or the username) and the checked avatar, and nothing else;
 * the viewer's own comment says "You" beside the account's own avatar and
 * has no "⋯".
 *
 * The app does not post comments: the last row opens the announcement in
 * the browser to write one. While the list loads it holds its room with two
 * skeleton rows of a comment's shape; a failure is one line, as is an empty
 * list.
 */
export function AnnouncementComments({ slug, hidden, onActions }: Props) {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const mayMeetMembers =
    auth.status === "signedIn" && typeof auth.account?.username === "string";
  const viewerId = auth.status === "signedIn" ? auth.account?.userId : null;
  const selfAvatarUrl =
    auth.status === "signedIn" ? auth.account?.avatarUrl : null;
  const locale = i18n.language;

  // What was asked for and its answer; an answer for another announcement,
  // language or account is not this list's.
  const request = mayMeetMembers ? `${slug}|${locale}|${viewerId ?? ""}` : null;
  const [answer, setAnswer] = useState<{
    request: string;
    comments: AnnouncementComment[] | "failed";
  } | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (request === null) return;
      let active = true;
      void fetchAnnouncementComments(slug, locale).then((comments) => {
        if (active) setAnswer({ request, comments });
      });
      return () => {
        active = false;
      };
    }, [request, slug, locale]),
  );

  if (request === null) return null;

  const comments = answer?.request === request ? answer.comments : null;
  const visible =
    comments === null || comments === "failed"
      ? null
      : visibleComments(comments, hidden);

  const rows =
    comments === null ? (
      [0, 1].map((i) => <CommentSkeleton key={i} index={i} />)
    ) : visible === null ? (
      <ListRow
        title={t("announcements.comments.loadFailed")}
        testID="announcement-comments-failed"
      />
    ) : visible.length === 0 ? (
      <ListRow
        title={t("announcements.comments.empty")}
        testID="announcement-comments-empty"
      />
    ) : (
      visible.map((comment) => (
        <CommentRow
          key={comment.id}
          comment={comment}
          selfName={t("leaderboard.you")}
          selfAvatarUrl={selfAvatarUrl}
          onActions={onActions}
        />
      ))
    );

  return (
    <View style={styles.section}>
      <ListSection title={t("announcements.comments.title")}>
        {rows}
      </ListSection>
      <ListSection>
        <ListRow
          title={t("announcements.comments.writeOnWeb")}
          accessory="external"
          onPress={() =>
            openWebPage(`/announcements/${encodeURIComponent(slug)}`, locale)
          }
          testID="announcement-comments-write"
        />
      </ListSection>
    </View>
  );
}

function CommentRow({
  comment,
  selfName,
  selfAvatarUrl,
  onActions,
}: {
  comment: AnnouncementComment;
  selfName: string;
  selfAvatarUrl: string | null | undefined;
  onActions: (player: ModeratedPlayer) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const author = comment.author;
  const name = author ? author.displayName || author.username : selfName;
  const avatarUrl = author ? author.avatarUrl : selfAvatarUrl;
  const date = formatAnnouncementDate(comment.createdAt, i18n.language);
  const meta = comment.edited
    ? `${date} · ${t("announcements.comments.edited")}`
    : date;

  return (
    <View
      style={[styles.comment, comment.threadId !== null && styles.reply]}
      testID={`announcement-comment-${comment.id}`}
    >
      <View style={styles.header}>
        <MemberLink
          username={author ? author.username : null}
          name={name}
          accessibilityLabel={`${name}, ${meta}`}
          style={styles.author}
          testID={`announcement-comment-${comment.id}-author`}
        >
          <MemberAvatar
            key={avatarUrl ?? ""}
            url={avatarUrl}
            size={AVATAR_SIZE}
            testID={`announcement-comment-${comment.id}-avatar`}
          />
          <View style={styles.meta}>
            <Text
              style={[styles.name, { color: colors.foreground }]}
              numberOfLines={2}
            >
              {name}
            </Text>
            <Text style={[styles.date, { color: colors.mutedForeground }]}>
              {meta}
            </Text>
          </View>
        </MemberLink>
        {author ? (
          <Pressable
            onPress={() =>
              onActions({
                userId: author.userId,
                name,
                reportTarget: {
                  targetType: "topic_post",
                  targetId: comment.id,
                },
              })
            }
            accessibilityRole="button"
            accessibilityLabel={t("leaderboard.actionsFor", { name })}
            testID={`announcement-comment-${comment.id}-actions`}
            style={({ pressed }) => [
              styles.actions,
              { backgroundColor: pressed ? colors.muted : "transparent" },
            ]}
          >
            <Ionicons
              name="ellipsis-horizontal"
              size={20}
              color={colors.mutedForeground}
            />
          </Pressable>
        ) : null}
      </View>
      {/* Plain text on purpose: no Markdown, no link detection. */}
      <Text style={[styles.body, { color: colors.foreground }]}>
        {comment.body}
      </Text>
    </View>
  );
}

/** The name and date bars' widths of the two placeholder rows. */
const SKELETON_WIDTHS = [
  ["40%", "88%"],
  ["30%", "64%"],
] as const;

/** A comment's shape while the list loads: avatar, name, date, two lines. */
function CommentSkeleton({ index }: { index: number }) {
  const [nameWidth, bodyWidth] =
    SKELETON_WIDTHS[index % 2] ?? SKELETON_WIDTHS[0];
  return (
    <View style={styles.comment}>
      <View style={styles.header}>
        <SkeletonBlock
          width={AVATAR_SIZE}
          height={AVATAR_SIZE}
          radius={AVATAR_SIZE / 2}
        />
        <View style={styles.meta}>
          <SkeletonText width={nameWidth} lineHeight={NAME_LINE} />
          <SkeletonText width={80} lineHeight={DATE_LINE} />
        </View>
      </View>
      <SkeletonText width="100%" lineHeight={BODY_LINE} />
      <SkeletonText width={bodyWidth} lineHeight={BODY_LINE} />
    </View>
  );
}

/** A leaderboard row's avatar and name sizes: the same member, drawn alike. */
const AVATAR_SIZE = 32;
const NAME_LINE = 20;
const DATE_LINE = 18;
const BODY_LINE = 22;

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
  reply: {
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
    lineHeight: NAME_LINE,
    fontWeight: fontWeight.medium,
  },
  date: {
    fontSize: fontSize.sm,
    lineHeight: DATE_LINE,
  },
  body: {
    fontSize: fontSize.md,
    lineHeight: BODY_LINE,
    paddingBottom: spacing.xs,
  },
  actions: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    borderRadius: borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
