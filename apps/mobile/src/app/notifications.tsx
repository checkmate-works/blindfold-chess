import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import { useAuth } from "../auth/use-auth";
import {
  ListRow,
  ListSection,
  LoadMoreRow,
  Screen,
  SegmentedControl,
  SkeletonListSection,
} from "../components";
import { AnnouncementListSection } from "../features/announcements/AnnouncementListSection";
import { useAnnouncementList } from "../features/announcements/use-announcement-list";
import { ModerationSnackbar } from "../features/moderation";
import {
  MemberNotificationRow,
  type MemberNotification,
} from "../features/notifications/MemberNotificationRow";
import type { NotificationTab } from "../features/notifications/notifications-api";
import {
  useNotificationList,
  type NotificationList,
} from "../features/notifications/use-notification-list";
import { useUnreadAnnouncements } from "../features/notifications/use-unread-announcements";
import { OWN_PROBLEM_ROUTES } from "../features/own-problems/own-problems-api";
import { problemPage } from "../features/problem-detail/problem-page";
import { HeaderIconButton } from "../navigation/HeaderIconButton";
import { ScreenNoticeSnackbar } from "../navigation/ScreenNoticeSnackbar";
import { spacing } from "../theme";
import { usePullToRefresh } from "../lib/use-pull-to-refresh";

/** Placeholder rows while the first page loads: about a screenful. */
const LIST_SKELETON_ROWS = 6;

const TABS: readonly NotificationTab[] = ["personal", "announcements"];

/**
 * Notifications (通知, the web's `/mypage/notifications`), opened from the
 * home tab's bell. For a signed-in player it has two tabs: what is addressed
 * to them ("Activity": a follow, a like, a reply, where the app has a screen
 * to open) and the operators' announcements. Which kinds reach the app is
 * the TSDoc of `notifications-api.ts`.
 *
 * @description
 * **The announcements' tab lists every public announcement**, the same list
 * in the same order as `/announcements`, with the unread dot laid over those
 * the player has a notification for (`useUnreadAnnouncements`). It does not
 * list the notifications themselves: an announcement published without one
 * would be missing, and a notification is deleted after 90 days, while this
 * tab is a way to the announcements that has to have them all.
 *
 * **Signed out** (or in a build with no backend) there is nothing addressed
 * to the player and no record of what they have read, so the screen is the
 * announcements alone, without tabs, dots or "Mark all as read", titled
 * "Announcements", and it asks the notifications' API for nothing. The bell
 * is there for everyone so that a player without an account can still reach
 * what the operators have to say.
 *
 * **It always opens on "Activity".** The dot on a tab says that something
 * unread is on that side. Opening on whichever side has it would make the
 * same bell lead to a different place each time.
 *
 * **"Mark all as read"** sits in the header, shown only while the tab on
 * screen has something unread, and clears that tab alone: the other side's
 * unread items have not been seen. It runs without asking: it changes
 * nothing but the dots, as on the web's page, where it does not ask either.
 *
 * An announcement's row opens it, and the announcement's screen marks it
 * read on the server (so one read from home's list is cleared too). A
 * member notification (`MemberNotificationRow`) opens the actor's profile
 * for a follow or a like on the player's arrival card, the board for a like
 * on their leaderboard entry, the announcement for a like on or a reply to
 * their comment under it, and the published game for what was done to it or
 * to the player's comment on it, and is marked read by its id as it opens.
 * A like on the game opens the game. What was done to the player's
 * post under a square or an opening, or in its thread, and a new post by a
 * member they follow, open the post's page. What was done to the player's
 * chunk or problem, or to their comment under one, opens that page.
 *
 * Whatever page it opens, a notification about a comment there opens it with
 * the comment scrolled into view and briefly highlighted (a game, on the
 * comment's move), except a problem's page, which opens at its top. When the
 * comment is no longer there to show (deleted, not yet through the text
 * check, its author blocked since) the page opens at its top, and a game on
 * that move, all the same.
 *
 * Each row turns read here at once rather than waiting for a reload; an unread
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
 */
export default function NotificationsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { status } = useAuth();
  const signedIn = status === "signedIn";
  const [tab, setTab] = useState<NotificationTab>("personal");
  const personal = useNotificationList(signedIn);
  const unread = useUnreadAnnouncements(signedIn);
  const announcements = useAnnouncementList(
    signedIn ? tab === "announcements" : status !== "loading",
  );

  const pullToRefresh = usePullToRefresh(() =>
    signedIn && tab === "personal"
      ? personal.reload()
      : Promise.all([announcements.reload(), unread.reload()]),
  );

  const openMemberNotification = (notification: MemberNotification) => {
    personal.markRead(notification.id);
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
        // The announcement's screen marks its own notification read as well.
        unread.markRead(notification.slug);
        router.push({
          pathname: "/announcements/[slug]",
          params: {
            slug: notification.slug,
            title: notification.title,
            ...commentParam(notification),
          },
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
          params: {
            slug: notification.slug,
            title: notification.title,
            ...commentParam(notification),
          },
        });
        return;
      case "chunkEditRequest":
        router.push({
          pathname: "/chunks/[slug]/edit-requests",
          params: { slug: notification.slug },
        });
        return;
      case "problemComment":
      case "problemCommentReply":
      case "problemCommentLike":
      case "problemLike":
      case "positionEditRequestAccepted":
        router.push(
          problemPage(
            notification.problemType,
            notification.problemId,
            notification.title,
          ),
        );
        return;
      case "positionEditRequest":
        router.push({
          pathname: `${OWN_PROBLEM_ROUTES[notification.problemType].practice}/edit-requests`,
          params: { id: notification.problemId },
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
            ...commentParam(notification),
          },
        });
        return;
    }
  };

  const hasUnread: Record<NotificationTab, boolean> = {
    personal: personal.unreadCount > 0,
    announcements: unread.count > 0,
  };

  return (
    <Screen edges={[]}>
      <Stack.Screen
        options={{
          title:
            signedIn || status === "loading"
              ? t("notifications.title")
              : t("announcements.title"),
          headerRight:
            signedIn && hasUnread[tab]
              ? () => (
                  <HeaderIconButton
                    icon="checkmark-done-outline"
                    accessibilityLabel={t("notifications.markAllRead")}
                    onPress={
                      tab === "personal"
                        ? personal.markAllRead
                        : unread.markAllRead
                    }
                    testID="notifications-mark-all-read"
                  />
                )
              : undefined,
        }}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          status === "loading" ? undefined : (
            <RefreshControl {...pullToRefresh} />
          )
        }
      >
        {status === "loading" ? (
          <SkeletonListSection rows={LIST_SKELETON_ROWS} subtitle />
        ) : !signedIn ? (
          <AnnouncementListSection announcements={announcements} />
        ) : (
          <>
            <SegmentedControl
              options={TABS.map((value) => {
                // Keys here: notifications.tabs.{personal,announcements}
                const label = t(`notifications.tabs.${value}`);
                return {
                  value,
                  label,
                  badge: hasUnread[value],
                  accessibilityLabel: hasUnread[value]
                    ? t("notifications.tabUnread", { label })
                    : undefined,
                };
              })}
              value={tab}
              onChange={setTab}
              testIDPrefix="notifications-tab-"
            />
            {tab === "personal" ? (
              <PersonalList
                notifications={personal}
                onOpen={openMemberNotification}
              />
            ) : (
              <AnnouncementListSection
                announcements={announcements}
                unreadSlugs={unread.slugs}
                onOpen={unread.markRead}
              />
            )}
          </>
        )}
      </ScrollView>
      <ScreenNoticeSnackbar />
      <ModerationSnackbar />
    </Screen>
  );
}

/** The param that opens a page on the comment a notification is about, if it names one. */
function commentParam({ commentId }: { commentId?: string }): {
  comment?: string;
} {
  return commentId === undefined ? {} : { comment: commentId };
}

/**
 * The "Activity" tab: a page of the server's at a time, with a row at the
 * end that reads the next, as the announcement list does.
 */
function PersonalList({
  notifications: { list, loadingMore, loadMore },
  onOpen,
}: {
  notifications: NotificationList;
  onOpen: (notification: MemberNotification) => void;
}) {
  const { t } = useTranslation();

  if (list === null) {
    return <SkeletonListSection rows={LIST_SKELETON_ROWS} subtitle />;
  }
  return (
    <ListSection>
      {list === "failed" ? (
        <ListRow title={t("notifications.loadFailed")} />
      ) : list.items.length === 0 ? (
        <ListRow title={t("notifications.empty")} />
      ) : (
        [
          ...list.items.map((notification) => (
            <MemberNotificationRow
              key={notification.id}
              notification={notification}
              onOpen={() => onOpen(notification)}
            />
          )),
          list.page < list.totalPages ? (
            <LoadMoreRow
              key="more"
              more={loadingMore ? "loading" : "idle"}
              onPress={() => void loadMore()}
              testID="notifications-more"
            />
          ) : null,
        ]
      )}
    </ListSection>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.md,
  },
});
