import { NotificationBell } from "../../../features/notifications/NotificationBell";
import { TabStack } from "../../../navigation/stack-options";

/**
 * The home tab's stack. Its header's trailing slot holds the notification
 * bell (`NotificationBell`), for everyone: signed out it leads to the
 * operators' announcements alone, and never has a dot. The account, records,
 * settings and Help & About are reached from the mypage tab.
 *
 * @description
 * - The bell, not the announcements section, carries what is unread: an
 *   announcement shown as unread has a read state per member. The bell is
 *   also a member's only way to the announcements from here: the home body
 *   lists them (`HomeAnnouncements`, the latest three and a row into the
 *   full list, the same for everyone) only for a player who is not a member,
 *   and shows a member the timeline instead.
 * - No "?" for the home tour. The tour is shown from the introduction, and
 *   a player sees it again by replaying the introduction from Help & About.
 */
export default function Layout() {
  return (
    <TabStack titleKey="tabs.home" headerRight={() => <NotificationBell />} />
  );
}
