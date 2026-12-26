import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { formatLocalDate } from "../../lib/format-local-date";
import { ListRow, UnreadDot } from "../../components";
import { type AnnouncementSummary } from "./announcements-api";

/**
 * One announcement in a `ListSection`: the title, the date under it, and
 * "Pinned" at the trailing edge of a pinned one. Opens the announcement.
 *
 * `unread` adds the app's unread dot and says so first when read out; the
 * lists that know nothing of the player's unread ones leave it off.
 * `onOpen` runs as the row is pressed, before the announcement opens.
 */
export function AnnouncementRow({
  announcement,
  unread = false,
  onOpen,
}: {
  announcement: AnnouncementSummary;
  unread?: boolean;
  onOpen?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const testID = `announcement-${announcement.slug}`;
  const date = formatLocalDate(announcement.publishedAt, i18n.language);
  const pinned = announcement.pinned ? t("announcements.pinned") : undefined;
  return (
    <ListRow
      testID={testID}
      title={announcement.title}
      subtitle={date}
      value={pinned}
      trailing={unread ? <UnreadDot testID={`${testID}-unread`} /> : undefined}
      accessibilityLabel={
        unread
          ? [t("notifications.unread"), announcement.title, date, pinned]
              .filter((part) => part !== undefined)
              .join(", ")
          : undefined
      }
      onPress={() => {
        onOpen?.();
        router.push({
          pathname: "/announcements/[slug]",
          params: { slug: announcement.slug, title: announcement.title },
        });
      }}
    />
  );
}
