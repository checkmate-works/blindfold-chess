import { useCallback, useEffect, useRef, useState } from "react";

import { appendUnlisted } from "./append-unlisted";

type NumberedPage<T> = {
  items: T[];
  /** 1-based. */
  page: number;
  totalPages: number;
};

export type NumberedPages<T> = {
  /** What has been read so far; `null` until the first page answers. */
  list: NumberedPage<T> | "failed" | null;
  loadingMore: boolean;
  /** Reads the next page onto the end. A failed one leaves the list as it is. */
  loadMore: () => Promise<void>;
  /** Reads the first page again, in place of what is listed. */
  reload: () => Promise<void>;
};

/**
 * A public list the server cuts into numbered pages, read a page at a time
 * in `language` and from the first page again when that changes: the
 * announcements and the articles.
 *
 * The first page is read the first time `enabled` is true, and what was read
 * is kept when it turns false again. An answer to an earlier read of the
 * first page (another language's, or a page after a list since replaced) is
 * dropped, so a slow one never overwrites what is now listed. `fetchPage`
 * must be the same function on every render.
 */
export function useNumberedPages<T extends { readonly slug: string }>(
  fetchPage: (
    page: number,
    language: string,
  ) => Promise<NumberedPage<T> | "failed">,
  language: string,
  enabled = true,
): NumberedPages<T> {
  const [list, setList] = useState<NumberedPages<T>["list"]>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [started, setStarted] = useState(enabled);
  if (enabled && !started) setStarted(true);
  // Numbers the reads of the first page, to tell the latest from the others.
  const latestRead = useRef(0);

  const reload = useCallback(async () => {
    const read = ++latestRead.current;
    const first = await fetchPage(1, language);
    if (read === latestRead.current) setList(first);
  }, [fetchPage, language]);

  useEffect(() => {
    if (started) void reload();
  }, [started, reload]);

  const loadMore = async () => {
    if (list === null || list === "failed") return;
    const read = latestRead.current;
    setLoadingMore(true);
    const next = await fetchPage(list.page + 1, language);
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
