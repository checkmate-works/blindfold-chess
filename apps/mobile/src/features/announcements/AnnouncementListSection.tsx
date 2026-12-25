import { useTranslation } from "react-i18next";

import { ListRow, ListSection, SkeletonListSection } from "../../components";
import { AnnouncementRow } from "./AnnouncementRow";
import type { AnnouncementList } from "./use-announcement-list";

/** Placeholder rows while the first page loads: about a screenful. */
const LIST_SKELETON_ROWS = 6;

/**
 * The list `useAnnouncementList` reads, in whichever state it is: its
 * placeholder, "could not load", "none yet", or the rows with one at the end
 * that reads the next page. Shared by the announcements' own screen and the
 * notifications' screen.
 *
 * `unreadSlugs` are the announcements to mark unread for a signed-in player
 * (none when left out), and `onOpen` hears of one as its row opens it, so
 * the caller can take its mark off.
 */
export function AnnouncementListSection({
  announcements: { list, loadingMore, loadMore },
  unreadSlugs,
  onOpen,
}: {
  announcements: AnnouncementList;
  unreadSlugs?: ReadonlySet<string>;
  onOpen?: (slug: string) => void;
}) {
  const { t } = useTranslation();

  if (list === null) {
    return <SkeletonListSection rows={LIST_SKELETON_ROWS} subtitle />;
  }
  return (
    <ListSection>
      {list === "failed" ? (
        <ListRow title={t("announcements.loadFailed")} />
      ) : list.items.length === 0 ? (
        <ListRow title={t("announcements.empty")} />
      ) : (
        [
          ...list.items.map((announcement) => (
            <AnnouncementRow
              key={announcement.slug}
              announcement={announcement}
              unread={unreadSlugs?.has(announcement.slug)}
              onOpen={() => onOpen?.(announcement.slug)}
            />
          )),
          list.page < list.totalPages ? (
            <ListRow
              key="more"
              testID="announcements-more"
              title={
                loadingMore ? t("records.loading") : t("announcements.loadMore")
              }
              accessory="none"
              disabled={loadingMore}
              onPress={() => void loadMore()}
            />
          ) : null,
        ]
      )}
    </ListSection>
  );
}
