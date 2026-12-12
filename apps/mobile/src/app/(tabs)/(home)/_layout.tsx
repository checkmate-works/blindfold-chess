import { NotificationBell } from "../../../features/notifications/NotificationBell";
import { TabStack } from "../../../navigation/stack-options";

/**
 * The home tab's stack. Its header's trailing slot holds the notification
 * bell (`NotificationBell`) for a signed-in player; the account, records,
 * settings and Help & About are reached from the mypage tab.
 *
 * @description
 * - The bell, not the announcements section, carries what is unread: an
 *   announcement sent as a notification has a read state per player, while
 *   the home body's announcements (`HomeAnnouncements`, the latest three and
 *   a row into the full list) are the same for everyone.
 * - No "?" for the home tour. The tour is shown from the introduction, and
 *   a player sees it again by replaying the introduction from Help & About.
 */
export default function Layout() {
  return (
    <TabStack titleKey="tabs.home" headerRight={() => <NotificationBell />} />
  );
}
