import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { HeaderIconButton } from "../../navigation/HeaderIconButton";
import { fetchUnreadNotificationCount } from "./notifications-api";

/**
 * The home tab's bell: opens the notifications (`/notifications`), with a
 * dot while any is unread.
 *
 * @description
 * Home is where the player lands, so it is where something new is noticed;
 * the header's trailing slot was free (no "?" and no other entry there).
 * Mypage, where the web keeps its notifications page, was not used: its tab
 * would need a badge of its own beside the play tab's, which already counts
 * paused games, and two tab badges would mean two things.
 *
 * Only a signed-in player has notifications, so nobody else sees the bell.
 * The count is read again each time home comes into focus, so coming back
 * from a notification just opened clears the dot. A failed read keeps the
 * last count rather than lighting or clearing the dot on a guess.
 */
export function NotificationBell() {
  const { status } = useAuth();
  if (status !== "signedIn") return null;
  return <SignedInBell />;
}

function SignedInBell() {
  const { t } = useTranslation();
  const router = useRouter();
  const [unread, setUnread] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let current = true;
      void fetchUnreadNotificationCount().then((count) => {
        if (current && count !== "failed") setUnread(count);
      });
      return () => {
        current = false;
      };
    }, []),
  );

  return (
    <HeaderIconButton
      icon="notifications-outline"
      accessibilityLabel={
        unread > 0 ? t("notifications.bellUnread") : t("notifications.bell")
      }
      badge={unread > 0}
      onPress={() => router.push("/notifications")}
      testID="header-notifications"
    />
  );
}
