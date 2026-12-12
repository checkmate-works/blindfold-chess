import type { LeaderboardEntry, LeaderboardPage } from "./leaderboard-api";

/** A row of the drawn list, with the React key it keeps across loads. */
export type LeaderboardListRow = {
  readonly key: string;
  readonly entry: LeaderboardEntry;
};

/**
 * The rows of `page` keyed for the list. A member's row is keyed by rank and
 * id, and the viewer's own by rank; an anonymous row (a private profile)
 * carries no id, so it is keyed by its page and place on the page instead,
 * which stay the same however the rows around it change.
 */
export function keyedRows(page: LeaderboardPage): LeaderboardListRow[] {
  return page.entries.map((entry, index) => ({
    key: `${entry.rank}:${
      entry.player?.userId ?? (entry.self ? "self" : `p${page.page}.${index}`)
    }`,
    entry,
  }));
}

/**
 * `rows` with `page`'s rows after them. A row whose key is already listed is
 * skipped: a member does not span two pages, but a board that changed
 * between the two requests could move one across the edge, and two rows
 * with one key would confuse React's list.
 */
export function appendPage(
  rows: readonly LeaderboardListRow[],
  page: LeaderboardPage,
): LeaderboardListRow[] {
  const seen = new Set(rows.map((row) => row.key));
  return [...rows, ...keyedRows(page).filter((row) => !seen.has(row.key))];
}

/** `rows` without the member `userId`, as a block leaves them. */
export function withoutPlayer(
  rows: readonly LeaderboardListRow[],
  userId: string,
): LeaderboardListRow[] {
  return rows.filter((row) => row.entry.player?.userId !== userId);
}
