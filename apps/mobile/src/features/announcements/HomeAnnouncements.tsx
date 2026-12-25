import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { ListRow, ListSection, SkeletonListSection } from "../../components";
import { AnnouncementRow } from "./AnnouncementRow";
import { useAnnouncementFirstPage } from "./use-announcement-first-page";

/**
 * How many announcements home shows. Home is where a player notices that
 * something is new, not where they browse: the rest are one row away.
 */
const HOME_ANNOUNCEMENTS_LIMIT = 3;

/**
 * The home tab's announcements: the first few of the list (pinned first,
 * then newest), and a row into the full list (`/announcements`).
 *
 * Only on the home of a player who is not a member (signed out, without a
 * username, suspended, or a build without accounts). A member's home has the
 * timeline there, and the announcements are behind the bell, in a tab of the
 * notifications that also knows which are unread.
 *
 * Read again whenever home comes into focus, so a new announcement shows up
 * without restarting the app. The last good page is kept on the device
 * (`useAnnouncementFirstPage`), so after the first launch the section is in
 * place on the first frame; before any page is known it draws placeholder
 * rows of the section's shape instead of nothing, so it does not appear
 * later and lengthen home under the player's thumb.
 *
 * "Announcements" is the panel's eyebrow rather than a heading over it: the
 * same caption the next-rank and daily-puzzle cards above carry inside
 * their frames, so the three blocks on home are labelled alike.
 *
 * Renders nothing when the request fails with nothing kept, or when there
 * are none: like the daily puzzle, a section saying "could not load" or
 * "nothing yet" would only stand between the player and the rest of home.
 */
export function HomeAnnouncements() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { state } = useAnnouncementFirstPage(i18n.language);

  const viewAll = (
    <ListRow
      key="all"
      testID="home-announcements-all"
      title={t("announcements.viewAll")}
      onPress={() => router.push("/announcements")}
    />
  );

  if (state.status === "loading") {
    return (
      <SkeletonListSection
        eyebrow={t("announcements.title")}
        rows={HOME_ANNOUNCEMENTS_LIMIT}
        subtitle
      >
        {viewAll}
      </SkeletonListSection>
    );
  }
  const items = state.status === "ready" ? state.value.items : [];
  if (items.length === 0) return null;

  return (
    <ListSection eyebrow={t("announcements.title")}>
      {items.slice(0, HOME_ANNOUNCEMENTS_LIMIT).map((announcement) => (
        <AnnouncementRow key={announcement.slug} announcement={announcement} />
      ))}
      {viewAll}
    </ListSection>
  );
}
