import { Stack, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  ListRow,
  ListSection,
  Screen,
  SkeletonListSection,
} from "../components";
import { formatAnnouncementDate } from "../features/announcements/announcements-api";
import {
  fetchNotificationPage,
  markNotificationsRead,
  type AppNotification,
  type NotificationPage,
} from "../features/notifications/notifications-api";
import { HeaderIconButton } from "../navigation/HeaderIconButton";
import { spacing, useTheme } from "../theme";

/** Placeholder rows while the first page loads: about a screenful. */
const LIST_SKELETON_ROWS = 6;

/**
 * Notifications (通知, the web's `/mypage/notifications`): the signed-in
 * player's in-app notifications, newest first, opened from the home tab's
 * bell. They are the announcements the operators sent as notifications;
 * why nothing else is here is the TSDoc of `notifications-api.ts`.
 *
 * @description
 * A row opens its announcement, and the announcement's screen marks it read
 * on the server (so one read from home's list is cleared too); the row
 * turns read here at once rather than waiting for a reload. An unread row
 * carries the bell's dot at its trailing edge.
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
  const [refreshing, setRefreshing] = useState(false);

  const loadFirst = useCallback(async () => {
    setList(await fetchNotificationPage(1, language));
  }, [language]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first read, as the announcement list makes it
    void loadFirst();
  }, [loadFirst]);

  const loadMore = async (current: NotificationPage) => {
    setLoadingMore(true);
    const next = await fetchNotificationPage(current.page + 1, language);
    setLoadingMore(false);
    // A failed page leaves the list as it is; the row stays to try again.
    if (next === "failed") return;
    const seen = new Set(current.items.map((item) => item.id));
    setList({
      ...next,
      items: [
        ...current.items,
        ...next.items.filter((item) => !seen.has(item.id)),
      ],
    });
  };

  /** Marks read here every row of `slug`, or every row, as the server will. */
  const markReadLocally = (slug: string | "all") =>
    setList((current) => {
      if (current === null || current === "failed") return current;
      const items = current.items.map((item) =>
        slug === "all" || item.slug === slug ? { ...item, read: true } : item,
      );
      return {
        ...current,
        items,
        unreadCount:
          slug === "all"
            ? 0
            : Math.max(
                0,
                current.unreadCount -
                  current.items.filter((i) => i.slug === slug && !i.read)
                    .length,
              ),
      };
    });

  const open = (notification: AppNotification) => {
    markReadLocally(notification.slug);
    router.push({
      pathname: "/announcements/[slug]",
      params: { slug: notification.slug, title: notification.title },
    });
  };

  const hasUnread =
    list !== null && list !== "failed" && list.unreadCount > 0;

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
                    markReadLocally("all");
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
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await loadFirst();
              setRefreshing(false);
            }}
          />
        }
      >
        {list === null ? (
          <SkeletonListSection rows={LIST_SKELETON_ROWS} subtitle />
        ) : (
          <ListSection>
            {list === "failed" ? (
              <ListRow title={t("notifications.loadFailed")} />
            ) : list.items.length === 0 ? (
              <ListRow title={t("notifications.empty")} />
            ) : (
              [
                ...list.items.map((notification) => (
                  <NotificationRow
                    key={notification.id}
                    notification={notification}
                    onPress={() => open(notification)}
                  />
                )),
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
    </Screen>
  );
}

function NotificationRow({
  notification,
  onPress,
}: {
  notification: AppNotification;
  onPress: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const date = formatAnnouncementDate(notification.createdAt, i18n.language);
  return (
    <ListRow
      testID={`notification-${notification.id}`}
      title={notification.title}
      subtitle={date}
      trailing={
        notification.read ? undefined : (
          <View
            testID={`notification-${notification.id}-unread`}
            style={[styles.unreadDot, { backgroundColor: colors.destructive }]}
          />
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
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
});
