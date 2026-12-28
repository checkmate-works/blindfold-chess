import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import { appendUnlisted } from "../../lib/append-unlisted";

/** One page of a list of problems, 1-based. */
type ProblemsPage<T> = {
  readonly problems: readonly T[];
  readonly page: number;
  readonly hasMore: boolean;
};

/** Reads one page; keep its identity stable, as a new one reads the list again. */
export type FetchProblemsPage<T> = (
  page: number,
) => Promise<ProblemsPage<T> | "failed">;

export type PagedProblemsState<T> =
  | { readonly status: "loading" }
  | { readonly status: "failed" }
  | {
      readonly status: "loaded";
      readonly problems: readonly T[];
      /** The last page read. */
      readonly page: number;
      readonly hasMore: boolean;
      /** The "Load more" request's state. */
      readonly more: "idle" | "loading" | "failed";
    };

type Loaded<T> = Extract<PagedProblemsState<T>, { status: "loaded" }>;

export type PagedProblems<T> = {
  state: PagedProblemsState<T>;
  /** Reads the list again, as many pages as it shows. */
  reload: () => Promise<void>;
  /** Reads the next page under the list; nothing while one is under way. */
  loadMore: () => Promise<void>;
  /** Changes one listed row in place (its like); nothing for one not listed. */
  updateRow: (id: string, patch: Partial<T>) => void;
};

/**
 * Reads the page after `loaded` under it. A problem published between two
 * reads moves the later ones a place down, so one already listed is skipped.
 */
async function readNext<T extends { readonly id: string }>(
  fetchPage: FetchProblemsPage<T>,
  loaded: Loaded<T> | null,
): Promise<Loaded<T> | "failed"> {
  const next = await fetchPage((loaded?.page ?? 0) + 1);
  if (next === "failed") return "failed";
  return {
    status: "loaded",
    problems: appendUnlisted(
      loaded?.problems ?? [],
      next.problems,
      (p) => p.id,
    ),
    page: next.page,
    hasMore: next.hasMore,
    more: "idle",
  };
}

/**
 * A list of problems of the viewer's: read whenever the screen comes into
 * focus, since what is in it changes elsewhere (on the web, on a problem's
 * page), and then a page more at a time. A refresh reads as many pages as are shown, so coming
 * back from a problem deep in the list does not cut it short, and a failed
 * one keeps what is shown.
 *
 * Each read takes a number and only the latest one's answer is used: a
 * "Load more" under way when a refresh starts would otherwise put its page
 * under a list that no longer ends where it began.
 *
 * A row changed while a page is being read keeps the change: the pages are
 * put under the rows as they are when the answer comes.
 *
 * `enabled` false (a list that is not the one shown) asks for nothing and
 * keeps what was read; turning true reads the list again.
 */
export function usePagedProblems<T extends { readonly id: string }>(
  fetchPage: FetchProblemsPage<T>,
  enabled = true,
): PagedProblems<T> {
  const [state, setState] = useState<PagedProblemsState<T>>({
    status: "loading",
  });
  const latest = useRef(state);
  const reads = useRef(0);

  const show = useCallback((next: PagedProblemsState<T>) => {
    latest.current = next;
    setState(next);
  }, []);

  const reload = useCallback(async () => {
    const read = ++reads.current;
    const shown = latest.current;
    const pages = shown.status === "loaded" ? shown.page : 1;
    let fresh: Loaded<T> | null = null;
    do {
      const next: Loaded<T> | "failed" = await readNext(fetchPage, fresh);
      if (read !== reads.current) return;
      if (next === "failed") {
        show(
          shown.status === "loaded"
            ? { ...shown, more: "idle" }
            : { status: "failed" },
        );
        return;
      }
      fresh = next;
    } while (fresh.hasMore && fresh.page < pages);
    show(fresh);
  }, [fetchPage, show]);

  const loadMore = useCallback(async () => {
    const shown = latest.current;
    if (shown.status !== "loaded" || !shown.hasMore || shown.more === "loading")
      return;
    const read = ++reads.current;
    show({ ...shown, more: "loading" });
    const next = await readNext(fetchPage, shown);
    if (read !== reads.current) return;
    const current = latest.current;
    if (current.status !== "loaded") return;
    show(
      next === "failed"
        ? { ...current, more: "failed" }
        : {
            ...next,
            problems: appendUnlisted(
              current.problems,
              next.problems,
              (p) => p.id,
            ),
          },
    );
  }, [fetchPage, show]);

  const updateRow = useCallback(
    (id: string, patch: Partial<T>) => {
      const shown = latest.current;
      if (shown.status !== "loaded") return;
      show({
        ...shown,
        problems: shown.problems.map((p) =>
          p.id === id ? { ...p, ...patch } : p,
        ),
      });
    },
    [show],
  );

  useFocusEffect(
    useCallback(() => {
      if (enabled) void reload();
    }, [enabled, reload]),
  );

  return { state, reload, loadMore, updateRow };
}
