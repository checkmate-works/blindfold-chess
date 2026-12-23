import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import type { RankPeriod } from "../records/records-api";
import {
  appendPage,
  keyedRows,
  type LeaderboardListRow,
} from "./leaderboard-list";
import type { LeaderboardFailure, RankedPage } from "./leaderboard-page";
import type { RankedRowEntry } from "./RankedPlayerRow";

type Loaded<E extends RankedRowEntry> = {
  status: "loaded";
  rows: LeaderboardListRow<E>[];
  /** The last page read, whose counts say whether there is another. */
  last: RankedPage<E>;
  /**
   * The viewer's own row, from page 1 or sent apart when it is on a later
   * page, and whether they are hidden.
   */
  viewerEntry: E | null;
  viewerHidden: boolean;
  /** The "Show more" request: none, in flight, or failed. */
  more: "idle" | "loading" | "failed";
};

export type LeaderboardListState<E extends RankedRowEntry> =
  | { status: "loading" }
  | { status: "failed" }
  /** Signed out, or signed in without a username: offer what is missing. */
  | { status: "signUp" }
  | Loaded<E>;

/**
 * The list of a leaderboard screen: its period, page 1 read on focus, and the
 * further pages of "Show more".
 *
 * `fetchPage` reads one page of a period and must keep its identity between
 * renders, since a new one reads page 1 again; `null` is a board the route
 * did not name, which only fails.
 */
export function useLeaderboardPages<E extends RankedRowEntry>(
  fetchPage:
    | ((
        period: RankPeriod,
        page: number,
      ) => Promise<RankedPage<E> | LeaderboardFailure>)
    | null,
  initialPeriod: RankPeriod,
) {
  const [period, setPeriod] = useState<RankPeriod>(initialPeriod);
  const [state, setState] = useState<LeaderboardListState<E>>(
    fetchPage ? { status: "loading" } : { status: "failed" },
  );
  /**
   * Bumped by every read of page 1 and when the screen loses the focus. A
   * request remembers the value it started under and drops its answer when it
   * has moved on: a slow "all time" answer would otherwise land under "This
   * week", and a "Show more" answer for the old period would append to the
   * new list.
   */
  const generation = useRef(0);

  const loadFirst = useCallback(async () => {
    if (!fetchPage) return;
    generation.current += 1;
    const started = generation.current;
    const result = await fetchPage(period, 1);
    if (started !== generation.current) return;
    if ("error" in result) {
      setState(
        result.error === "signedOut" || result.error === "profileRequired"
          ? { status: "signUp" }
          : { status: "failed" },
      );
      return;
    }
    setState({
      status: "loaded",
      rows: keyedRows(result),
      last: result,
      // The server sends the viewer's row apart only when it falls on
      // another page; on page 1 it is one of the entries. "Your rank"
      // shows it either way, as the web does.
      viewerEntry:
        result.viewerEntry ??
        result.entries.find((entry) => entry.self) ??
        null,
      viewerHidden: result.viewerHidden,
      more: "idle",
    });
  }, [fetchPage, period]);

  // Read on focus, not only on mount: a player who signs up or picks a
  // username from the account offer comes back to this screen, which then
  // has the board to show, and one who blocked a member on their profile
  // comes back to a board without them. Losing the focus drops any answer in
  // flight.
  useFocusEffect(
    useCallback(() => {
      void loadFirst();
      return () => {
        generation.current += 1;
      };
    }, [loadFirst]),
  );

  const changePeriod = (next: RankPeriod) => {
    if (next === period) return;
    setState({ status: "loading" });
    setPeriod(next);
  };

  const loadMore = async () => {
    if (!fetchPage) return;
    if (state.status !== "loaded" || state.more === "loading") return;
    const started = generation.current;
    const page = state.last.page + 1;
    setState((current) =>
      current.status === "loaded" ? { ...current, more: "loading" } : current,
    );
    const result = await fetchPage(period, page);
    if (started !== generation.current) return;
    setState((current) => {
      if (current.status !== "loaded") return current;
      return "error" in result
        ? { ...current, more: "failed" }
        : {
            ...current,
            rows: appendPage(current.rows, result),
            last: result,
            more: "idle",
          };
    });
  };

  return {
    period,
    changePeriod,
    state,
    loadFirst,
    loadMore,
    /** Whether there is a board to read: `false` when `fetchPage` is `null`. */
    hasBoard: fetchPage !== null,
  };
}

/** What {@link useLeaderboardPages} hands to the screen's list. */
export type LeaderboardPages<E extends RankedRowEntry> = ReturnType<
  typeof useLeaderboardPages<E>
>;
