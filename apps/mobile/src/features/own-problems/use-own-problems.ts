import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import { appendUnlisted } from "../../lib/append-unlisted";
import {
  fetchOwnProblems,
  type OwnProblem,
  type OwnProblemKind,
} from "./own-problems-api";

export type OwnProblemsState =
  | { readonly status: "loading" }
  | { readonly status: "failed" }
  | {
      readonly status: "loaded";
      readonly problems: readonly OwnProblem[];
      /** The last page read. */
      readonly page: number;
      readonly hasMore: boolean;
      /** The "Load more" request's state. */
      readonly more: "idle" | "loading" | "failed";
    };

type Loaded = Extract<OwnProblemsState, { status: "loaded" }>;

/**
 * Reads the page after `loaded` under it. A problem published between two
 * reads moves the later ones a place down, so one already listed is skipped.
 */
async function readNext(
  kind: OwnProblemKind,
  loaded: Loaded | null,
): Promise<Loaded | "failed"> {
  const next = await fetchOwnProblems(kind, (loaded?.page ?? 0) + 1);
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
 * The viewer's own published problems of `kind`: read whenever the screen
 * comes into focus, since they are edited and deleted on the web, and then a
 * page more at a time. A refresh reads as many pages as are shown, so coming
 * back from a problem deep in the list does not cut it short, and a failed
 * one keeps what is shown.
 *
 * Each read takes a number and only the latest one's answer is used: a
 * "Load more" under way when a refresh starts would otherwise put its page
 * under a list that no longer ends where it began.
 */
export function useOwnProblems(kind: OwnProblemKind): {
  state: OwnProblemsState;
  reload: () => Promise<void>;
  loadMore: () => Promise<void>;
} {
  const [state, setState] = useState<OwnProblemsState>({ status: "loading" });
  const latest = useRef(state);
  const reads = useRef(0);

  const show = useCallback((next: OwnProblemsState) => {
    latest.current = next;
    setState(next);
  }, []);

  const reload = useCallback(async () => {
    const read = ++reads.current;
    const shown = latest.current;
    const pages = shown.status === "loaded" ? shown.page : 1;
    let fresh: Loaded | null = null;
    do {
      const next: Loaded | "failed" = await readNext(kind, fresh);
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
  }, [kind, show]);

  const loadMore = useCallback(async () => {
    const shown = latest.current;
    if (shown.status !== "loaded" || !shown.hasMore || shown.more === "loading")
      return;
    const read = ++reads.current;
    show({ ...shown, more: "loading" });
    const next = await readNext(kind, shown);
    if (read !== reads.current) return;
    show(next === "failed" ? { ...shown, more: "failed" } : next);
  }, [kind, show]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  return { state, reload, loadMore };
}
