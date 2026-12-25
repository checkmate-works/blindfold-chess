import { Stack, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import {
  ListRow,
  ListSection,
  Screen,
  SkeletonListSection,
  UnreadDot,
} from "../components";
import { formatAnnouncementDate } from "../features/announcements/announcements-api";
import { ModerationSnackbar } from "../features/moderation";
import {
  MemberNotificationRow,
  type MemberNotification,
} from "../features/notifications/MemberNotificationRow";
import {
  fetchNotificationPage,
  markNotificationsRead,
  type AppNotification,
  type NotificationPage,
} from "../features/notifications/notifications-api";
import { HeaderIconButton } from "../navigation/HeaderIconButton";
import { ScreenNoticeSnackbar } from "../navigation/ScreenNoticeSnackbar";
import { spacing } from "../theme";
import { appendUnlisted } from "../lib/append-unlisted";
import { usePullToRefresh } from "../lib/use-pull-to-refresh";

/** Placeholder rows while the first page loads: about a screenful. */
const LIST_SKELETON_ROWS = 6;

/**
 * Notifications (通知, the web's `/mypage/notifications`): the signed-in
 * player's in-app notifications, newest first, opened from the home tab's
 * bell: the announcements the operators sent as notifications, and what
 * another member did to the player (a follow, a like, a reply) where the
 * app has a screen to open. Which kinds reach the app is the TSDoc of
 * `notifications-api.ts`.
 *
 * @description
 * An announcement's row opens it, and the announcement's screen marks it
 * read on the server (so one read from home's list is cleared too). A
 * member notification (`MemberNotificationRow`) opens the actor's profile
 * for a follow or a like on the player's arrival card, the board for a like
 * on their leaderboard entry, the announcement for a like on or a reply to
 * their comment under it, and the published game for what was done to it or
 * to the player's comment on it, and is marked read by its id as it opens.
 * A notification about a comment on a game opens the game on the comment's
 * move with the comment scrolled into view and briefly highlighted; when
 * the comment is no longer there to show (deleted, not yet through the text
 * check, its author blocked since) the game opens on that move all the
 * same. A like on the game opens the game. What was done to the player's
 * post under a square or an opening, or in its thread, and a new post by a
 * member they follow, open the post's page. Each
 * row turns read here at once rather than waiting for a reload; an unread
 * row carries the bell's dot at its trailing edge.
 *
 * Report and Block for a notification's member are on their profile, which
 * the row's avatar opens: a row shows only the member and what they did, so
 * it has no "⋯" of its own (`MemberNotificationRow`). Once the player blocks
 * them there, the server leaves their rows out, from the list's next load.
 *
 * A published game opened from here closes back onto this screen when its
 * author is blocked or the player withdraws it, so both snackbars are drawn
 * here: the block's notice carries its Undo.
 *
 * "Mark all as read" sits in the header, shown only while something is
 * unread, and runs without asking: it changes nothing but the dots, as on
 * the web's page, where it does not ask either.
 *
 * A page of the server's at a time, with a row at the end that reads the
 * next, as the announcement list does.
 */
export default function NotificationsScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const language = i18n.language;
  const [list, setList] = useState<NotificationPage | "failed" | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadFirst = useCallback(async () => {
    setList(await fetchNotificationPage(1, language));
  }, [language]);

  const pullToRefresh = usePullToRefresh(loadFirst);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- the first read, as the announcement list makes it
    void loadFirst();
  }, [loadFirst]);

  const loadMore = async (current: NotificationPage) => {
    setLoadingMore(true);
    const next = await fetchNotificationPage(current.page + 1, language);
    setLoadingMore(false);
    // A failed page leaves the list as it is; the row stays to try again.
    if (next === "failed") return;
    setList({
      ...next,
      items: appendUnlisted(current.items, next.items, (item) => item.id),
    });
  };

  /** Marks read here the rows `matches` picks, as the server will. */
  const markReadLocally = (matches: (item: AppNotification) => boolean) =>
    setList((current) => {
      if (current === null || current === "failed") return current;
      const marked = current.items.filter(
        (item) => matches(item) && !item.read,
      ).length;
      return {
        ...current,
        items: current.items.map((item) =>
          matches(item) ? { ...item, read: true } : item,
        ),
        unreadCount: Math.max(0, current.unreadCount - marked),
      };
    });

  const openAnnouncement = (notification: AppNotification) => {
    if (notification.kind !== "announcement") return;
    const { slug, title } = notification;
    markReadLocally(
      (item) => item.kind === "announcement" && item.slug === slug,
    );
    router.push({ pathname: "/announcements/[slug]", params: { slug, title } });
  };

  const openMemberNotification = (notification: MemberNotification) => {
    markReadLocally((item) => item.id === notification.id);
    void markNotificationsRead({ id: notification.id });
    switch (notification.kind) {
      case "follow":
      case "joinLike":
        router.push({
          pathname: "/members/[username]",
          params: { username: notification.actor.username },
        });
        return;
      case "rankUpdateLike":
        router.push({
          pathname: "/leaderboard/[module]/[key]",
          params: {
            module: notification.module,
            key: notification.leaderboardKey,
          },
        });
        return;
      case "commentLike":
      case "commentReply":
        router.push({
          pathname: "/announcements/[slug]",
          params: { slug: notification.slug, title: notification.title },
        });
        return;
      case "gameComment":
      case "gameCommentReply":
      case "gameCommentLike":
        router.push({
          pathname: "/play/shared/[id]",
          params: {
            id: notification.gameId,
            comment: notification.commentId,
            ...(notification.ply === null
              ? {}
              : { ply: String(notification.ply) }),
          },
        });
        return;
      case "chunkComment":
      case "chunkCommentReply":
      case "chunkCommentLike":
      case "chunkLike":
      case "chunkEditRequestAccepted":
        router.push({
          pathname: "/chunks/[slug]",
          params: { slug: notification.slug, title: notification.title },
        });
        return;
      case "chunkEditRequest":
        router.push({
          pathname: "/chunks/[slug]/edit-requests",
          params: { slug: notification.slug },
        });
        return;
      case "gameLike":
        router.push({
          pathname: "/play/shared/[id]",
          params: { id: notification.gameId },
        });
        return;
      case "postComment":
      case "postReply":
      case "postLike":
      case "followedPost":
        router.push({
          pathname: "/topics/posts/[postId]",
          params: {
            postId: notification.postId,
            kind: notification.topicKind,
            key: notification.topicKey,
          },
        });
        return;
    }
  };

  const shown = list === null || list === "failed" ? [] : list.items;

  const hasUnread = list !== null && list !== "failed" && list.unreadCount > 0;

  return (
    <Screen edges={[]}>
      <Stack.Screen
        options={{
          headerRight: hasUnread
            ? () => (
                <HeaderIconButton
                  icon="checkmark-done-outline"
                  accessibilityLabel={t("notifications.markAllRead")}
                  onPress={() => {
                    markReadLocally(() => true);
                    void markNotificationsRead("all");
                  }}
                  testID="notifications-mark-all-read"
                />
              )
            : undefined,
        }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl {...pullToRefresh} />}
      >
        {list === null ? (
          <SkeletonListSection rows={LIST_SKELETON_ROWS} subtitle />
        ) : (
          <ListSection>
            {list === "failed" ? (
              <ListRow title={t("notifications.loadFailed")} />
            ) : shown.length === 0 ? (
              <ListRow title={t("notifications.empty")} />
            ) : (
              [
                ...shown.map((notification) =>
                  notification.kind === "announcement" ? (
                    <NotificationRow
                      key={notification.id}
                      notification={notification}
                      onPress={() => openAnnouncement(notification)}
                    />
                  ) : (
                    <MemberNotificationRow
                      key={notification.id}
                      notification={notification}
                      onOpen={() => openMemberNotification(notification)}
                    />
                  ),
                ),
                list.page < list.totalPages ? (
                  <ListRow
                    key="more"
                    testID="notifications-more"
                    title={
                      loadingMore
                        ? t("records.loading")
                        : t("announcements.loadMore")
                    }
                    accessory="none"
                    disabled={loadingMore}
                    onPress={() => void loadMore(list)}
                  />
                ) : null,
              ]
            )}
          </ListSection>
        )}
      </ScrollView>
      <ScreenNoticeSnackbar />
      <ModerationSnackbar />
    </Screen>
  );
}

function NotificationRow({
  notification,
  onPress,
}: {
  notification: Extract<AppNotification, { kind: "announcement" }>;
  onPress: () => void;
}) {
  const { t, i18n } = useTranslation();
  const date = formatAnnouncementDate(notification.createdAt, i18n.language);
  return (
    <ListRow
      testID={`notification-${notification.id}`}
      title={notification.title}
      subtitle={date}
      trailing={
        notification.read ? undefined : (
          <UnreadDot testID={`notification-${notification.id}-unread`} />
        )
      }
      accessibilityLabel={
        notification.read
          ? undefined
          : `${t("notifications.unread")}, ${notification.title}, ${date}`
      }
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
  },
});
