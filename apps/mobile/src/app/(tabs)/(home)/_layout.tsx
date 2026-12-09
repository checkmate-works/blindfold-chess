import { TabStack } from "../../../navigation/stack-options";

/**
 * The home tab's stack. The account, the user's records, settings and
 * Help & About are reached from the mypage tab, so the header carries
 * nothing at its right, as the play and practice tabs' headers do.
 *
 * @description
 * The empty right side is deliberate; nothing is waiting to fill it:
 * - No bell for announcements. Announcements have no unread state, so a
 *   bell would have nothing to mark; they are in the home body instead
 *   (`HomeAnnouncements`: the latest three and a row into the full list).
 * - No "?" for the home tour. The tour is shown from the introduction, and
 *   a player sees it again by replaying the introduction from Help & About.
 */
export default function Layout() {
  return <TabStack titleKey="tabs.home" />;
}
