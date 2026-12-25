import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { HeaderIconButton } from "../../navigation/HeaderIconButton";
import { fetchUnreadNotificationCount } from "./notifications-api";

/**
 * The home tab's bell: opens the notifications (`/notifications`), with a
 * dot while anything is unread on either of that screen's tabs. The bell is
 * one, so it says only that there is something; the dots on the tabs say on
 * which side.
 *
 * @description
 * Home is where the player lands, so it is where something new is noticed;
 * the header's trailing slot was free (no "?" and no other entry there).
 * Mypage, where the web keeps its notifications page, was not used: its tab
 * would need a badge of its own beside the play tab's, which already counts
 * paused games, and two tab badges would mean two things.
 *
 * Everyone has the bell, signed in or not, since behind it are the
 * operators' announcements too, which a player without an account has to be
 * able to reach. What is unread is recorded per member, so for anyone else
 * (signed out, or a build with no backend) no count is read and there is no
 * dot. Signing out or in starts the bell afresh, so one player's dot is
 * never left for the next.
 *
 * The count is read again each time home comes into focus, so coming back
 * from a notification just opened clears the dot. A failed read keeps the
 * last count rather than lighting or clearing the dot on a guess.
 */
export function NotificationBell() {
  const signedIn = useAuth().status === "signedIn";
  // The key drops the count with the session it was read for.
  return <Bell key={signedIn ? "member" : "guest"} signedIn={signedIn} />;
}

function Bell({ signedIn }: { signedIn: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [unread, setUnread] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!signedIn) return;
      let current = true;
      void fetchUnreadNotificationCount().then((count) => {
        if (current && count !== "failed") setUnread(count);
      });
      return () => {
        current = false;
      };
    }, [signedIn]),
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
