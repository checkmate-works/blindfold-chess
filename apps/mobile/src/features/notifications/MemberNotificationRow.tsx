import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { UnreadDot } from "../../components";
import { MemberAvatar } from "../../components/MemberAvatar";
import { formatAnnouncementDate } from "../announcements/announcements-api";
import { boardTitle } from "../leaderboard/leaderboard-route";
import { MemberLink } from "../members/MemberLink";
import type { ModeratedPlayer } from "../moderation";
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
 * One notification about what another member did, as a row of the
 * notifications list: the actor's avatar, the sentence ("Bob liked your
 * comment") over what it is about and when, the unread dot, and the "⋯"
 * with Report and Block.
 *
 * @description
 * Three buttons side by side, so a screen reader reaches each: the avatar
 * opens the actor's profile (`MemberLink`), the sentence opens what the
 * notification is about (`onOpen`), and the "⋯" opens `PlayerActionsSheet`
 * for the actor, as on every other line where the app names a member. The
 * actor arrives already checked by the server (nameable, not blocked, an
 * avatar only once it passed); the row draws what it is given.
 */
export function MemberNotificationRow({
  notification,
  onOpen,
  onActions,
}: {
  notification: MemberNotification;
  onOpen: () => void;
  onActions: (player: ModeratedPlayer) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { actor } = notification;
  const name = actor.displayName ?? actor.username;
  // notifications.member.{follow,joinLike,rankUpdateLike,commentLike,commentReply}
  const message = t(`notifications.member.${notification.kind}`, { name });
  const date = formatAnnouncementDate(notification.createdAt, i18n.language);
  const about =
    notification.kind === "rankUpdateLike"
      ? boardTitle(t, notification.module, notification.leaderboardKey)
      : notification.kind === "commentLike" ||
          notification.kind === "commentReply"
        ? notification.title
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
      <Pressable
        onPress={() => onActions({ userId: actor.userId, name })}
        accessibilityRole="button"
        accessibilityLabel={t("leaderboard.actionsFor", { name })}
        testID={`${testID}-actions`}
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
  // Takes the room left; a long sentence wraps rather than pushing the "⋯".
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
  actions: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    borderRadius: borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
