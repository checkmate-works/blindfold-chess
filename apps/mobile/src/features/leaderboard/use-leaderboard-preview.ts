import { useCallback, useEffect, useRef, useState } from "react";

import type { RankPeriod } from "../records/records-api";
import { fetchLeaderboardPage, type LeaderboardEntry } from "./leaderboard-api";

/** How many rows a preview shows: the podium. */
export const PREVIEW_ROWS = 3;

/** The top of a board, and the period it was read for. */
export type LeaderboardPreview = {
  period: RankPeriod;
  entries: LeaderboardEntry[];
};

export type LeaderboardPreviewState =
  | { status: "loading" }
  | { status: "failed" }
  | ({ status: "loaded" } & LeaderboardPreview);

/**
 * The top three of a board, for the period the web's practice pages preview
 * (`resolveLeaderboardWithFallback`): this week as soon as one member has a
 * row in it, all time otherwise. `null` when either read fails; a failed
 * week is not passed off as an empty one, which would show the all-time
 * podium as if nobody had played this week.
 *
 * A week whose only rows are of members the viewer has blocked arrives with
 * none, and falls back too: there would be nothing to draw for it.
 *
 * All time with no rows either is a board nobody has played, `entries: []`.
 */
export async function fetchLeaderboardPreview(
  module: string,
  key: string,
): Promise<LeaderboardPreview | null> {
  for (const period of ["weekly", "all-time"] as const) {
    const page = await fetchLeaderboardPage({ module, key, period, page: 1 });
    if ("error" in page) return null;
    if (page.entries.length > 0 || period === "all-time") {
      return { period, entries: page.entries.slice(0, PREVIEW_ROWS) };
    }
  }
  return null;
}

/**
 * {@link fetchLeaderboardPreview} for a part that comes and goes on its
 * screen (a sheet): read each time `active` turns true, and again on
 * `reload`.
 *
 * What was read for the same board stays drawn while a new read runs, so
 * opening the sheet again does not go through the placeholder; another
 * board (the player picked another piece) starts from the placeholder. An
 * answer that a later read has overtaken is dropped.
 */
export function useLeaderboardPreview(
  module: string,
  key: string,
  active: boolean,
): { state: LeaderboardPreviewState; reload: () => void } {
  const board = `${module}:${key}`;
  const [read, setRead] = useState<{
    board: string;
    preview: LeaderboardPreview | null;
  }>();
  const generation = useRef(0);

  const load = useCallback(() => {
    generation.current += 1;
    const started = generation.current;
    void fetchLeaderboardPreview(module, key).then((preview) => {
      if (started === generation.current) setRead({ board, preview });
    });
  }, [module, key, board]);

  // `reload` reads the board shown when it is called, not the one shown when
  // the caller got hold of it: a caller that waited for a request first would
  // otherwise overtake the read of a board picked since.
  const latestLoad = useRef(load);
  useEffect(() => {
    latestLoad.current = load;
  }, [load]);
  const reload = useCallback(() => latestLoad.current(), []);

  useEffect(() => {
    if (!active) return;
    load();
    return () => {
      generation.current += 1;
    };
  }, [active, load]);

  if (read?.board !== board) return { state: { status: "loading" }, reload };
  return {
    state: read.preview
      ? { status: "loaded", ...read.preview }
      : { status: "failed" },
    reload,
  };
}
