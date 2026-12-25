import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { appendUnlisted } from "../../lib/append-unlisted";
import {
  fetchAnnouncementPage,
  type AnnouncementPage,
} from "./announcements-api";

export type AnnouncementList = {
  /** What has been read so far; `null` until the first page answers. */
  list: AnnouncementPage | "failed" | null;
  loadingMore: boolean;
  /** Reads the next page onto the end. A failed one leaves the list as it is. */
  loadMore: () => Promise<void>;
  /** Reads the first page again, in place of what is listed. */
  reload: () => Promise<void>;
};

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
  const [list, setList] = useState<AnnouncementList["list"]>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [started, setStarted] = useState(enabled);
  if (enabled && !started) setStarted(true);
  // The latest first-page read: an answer to an earlier one (another
  // language's, or a page after a list since replaced) is dropped.
  const latestRead = useRef(0);

  const reload = useCallback(async () => {
    const read = ++latestRead.current;
    const first = await fetchAnnouncementPage(1, language);
    if (read === latestRead.current) setList(first);
  }, [language]);

  useEffect(() => {
    if (started) void reload();
  }, [started, reload]);

  const loadMore = async () => {
    if (list === null || list === "failed") return;
    const read = latestRead.current;
    setLoadingMore(true);
    const next = await fetchAnnouncementPage(list.page + 1, language);
    setLoadingMore(false);
    // A failed page leaves the list as it is; the row stays to try again.
    if (next === "failed" || read !== latestRead.current) return;
    setList({
      items: appendUnlisted(list.items, next.items, (item) => item.slug),
      page: next.page,
      totalPages: next.totalPages,
    });
  };

  return { list, loadingMore, loadMore, reload };
}
