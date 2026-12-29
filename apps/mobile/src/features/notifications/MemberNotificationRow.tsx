import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { UnreadDot } from "../../components";
import { MemberAvatar } from "../../components/MemberAvatar";
import { memberName } from "../../lib/member-name";
import { boardTitle } from "../leaderboard/leaderboard-route";
import { MemberLink } from "../members/MemberLink";
import { formatLocalDate } from "../../lib/format-local-date";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import type { AppNotification } from "./notifications-api";

/** A notification about another member: every kind but `announcement`. */
export type MemberNotification = Exclude<
  AppNotification,
  { kind: "announcement" }
>;

const AVATAR_SIZE = 40;

/**
 * Whether the notification is about a chunk, whose sentences are with the
 * chunks' words. Told by the kind's prefix, as the server types these kinds,
 * so that a new one is worded from there without being listed here.
 */
function isChunkNotification(
  notification: MemberNotification,
): notification is Extract<MemberNotification, { kind: `chunk${string}` }> {
  return notification.kind.startsWith("chunk");
}

/**
 * One notification about what another member did, as a row of the
 * notifications list: the actor's avatar, the sentence ("Bob liked your
 * comment") over what it is about and when, and the unread dot.
 *
 * @description
 * Two buttons side by side, so a screen reader reaches each: the avatar
 * opens the actor's profile (`MemberLink`), and the sentence opens what the
 * notification is about (`onOpen`). The row has no "⋯": Report and Block are
 * on the actor's profile, one tap away through the avatar, as for every line
 * that shows only a member. A notification shows nothing the member wrote,
 * only their name and avatar and what they did, so a report of the member is
 * all there is to make from it, and a third button on every row would crowd
 * the list. The actor arrives already checked by the server (nameable, not
 * blocked, an avatar only once it passed); the row draws what it is given.
 */
export function MemberNotificationRow({
  notification,
  onOpen,
}: {
  notification: MemberNotification;
  onOpen: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { actor } = notification;
  const name = memberName(actor);
  // notifications.member.{follow,joinLike,rankUpdateLike,commentLike,commentReply,
  //   gameComment,gameCommentReply,gameCommentLike,gameLike,
  //   postComment,postReply,postLike,followedPost,
  //   problemComment,problemCommentReply,problemCommentLike,problemLike,
  //   positionEditRequest,positionEditRequestAccepted}, and for a chunk
  // chunks.notifications.{chunkComment,chunkCommentReply,chunkCommentLike,
  //   chunkLike,chunkEditRequest,chunkEditRequestAccepted}
  const message = isChunkNotification(notification)
    ? t(`chunks.notifications.${notification.kind}`, { name })
    : t(`notifications.member.${notification.kind}`, { name });
  const date = formatLocalDate(notification.createdAt, i18n.language);
  // A game notification names no more than its sentence does: the server
  // sends the game's id, not its title, and the game it opens says the rest.
  const about =
    notification.kind === "rankUpdateLike"
      ? boardTitle(t, notification.module, notification.leaderboardKey)
      : "title" in notification
        ? // An announcement's title is the operators'; a chunk's or a
          // problem's is its author's, sent only for one the viewer is
          // shown, and drawn as plain text.
          notification.title
        : null;
  const detail = about === null ? date : `${about} · ${date}`;
  const testID = `notification-${notification.id}`;

  return (
    <View style={styles.row}>
      <MemberLink
        username={actor.username}
        name={name}
        style={styles.avatar}
        testID={`${testID}-actor`}
      >
        <MemberAvatar
          key={actor.avatarUrl ?? ""}
          url={actor.avatarUrl}
          size={AVATAR_SIZE}
        />
      </MemberLink>
      <Pressable
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={
          notification.read
            ? `${message}, ${detail}`
            : `${t("notifications.unread")}, ${message}, ${detail}`
        }
        testID={testID}
        style={({ pressed }) => [
          styles.body,
          pressed && { backgroundColor: colors.muted },
        ]}
      >
        <View style={styles.texts}>
          <Text style={[styles.message, { color: colors.foreground }]}>
            {message}
          </Text>
          <Text style={[styles.detail, { color: colors.mutedForeground }]}>
            {detail}
          </Text>
        </View>
        {notification.read ? null : <UnreadDot testID={`${testID}-unread`} />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  avatar: {
    minWidth: touchTarget.actionSize,
    minHeight: touchTarget.actionSize,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: borderRadius.full,
  },
  // Takes the room left; a long sentence wraps rather than pushing the dot.
  body: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
    paddingHorizontal: spacing.xs,
    borderRadius: borderRadius.md,
  },
  texts: {
    flex: 1,
    gap: 2,
  },
  message: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.medium,
  },
  detail: {
    fontSize: fontSize.sm,
  },
});
