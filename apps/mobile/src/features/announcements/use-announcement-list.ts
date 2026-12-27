import { useTranslation } from "react-i18next";

import {
  useNumberedPages,
  type NumberedPages,
} from "../../lib/use-numbered-pages";
import {
  fetchAnnouncementPage,
  type AnnouncementSummary,
} from "./announcements-api";

export type AnnouncementList = NumberedPages<AnnouncementSummary>;

/**
 * Every public announcement, pinned first then newest, a page of the
 * server's at a time, in the app's language and read again when that
 * changes. Drawn by `AnnouncementListSection`.
 *
 * The first page is read the first time `enabled` is true, so a list behind
 * a tab costs no request until the tab is opened. What was read is kept when
 * `enabled` turns false again: coming back to the tab shows the list where
 * it was instead of its placeholder. Announcements are the same for
 * everyone, so nothing has to be dropped when the player signs out.
 */
export function useAnnouncementList(enabled: boolean): AnnouncementList {
  const language = useTranslation().i18n.language;
  return useNumberedPages(fetchAnnouncementPage, language, enabled);
}
