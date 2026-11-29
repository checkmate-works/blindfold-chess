import { useCallback } from "react";

import { useCachedResource } from "../../lib/cached-resource";
import { fetchAnnouncementPage, isAnnouncementPage } from "./announcements-api";

/**
 * The first page of announcements in `locale`, through a cached read
 * (`useCachedResource`): home's announcements section draws the last good
 * page at once and refreshes it on focus. The announcements list reads its
 * pages on its own and does not use this cache.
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
