import { useCallback } from "react";

import { useCachedResource } from "../../lib/cached-resource";
import { fetchAnnouncementPage, isAnnouncementPage } from "./announcements-api";

/**
 * The first page of announcements in `locale`, through a cached read
 * (`useCachedResource`): home and the announcements list draw the last good
 * page at once and refresh it on focus. Later pages are not cached; they
 * are read only when the list is scrolled to them.
 */
export function useAnnouncementFirstPage(locale: string) {
  const fetchFirstPage = useCallback(
    () => fetchAnnouncementPage(1, locale),
    [locale],
  );
  return useCachedResource(
    `announcements:${locale}`,
    fetchFirstPage,
    isAnnouncementPage,
  );
}
