/**
 * Rows per page of a challenge leaderboard. The web paginates its boards by
 * this, and the mobile app uses it to open a board on the page that holds a
 * player's rank, so the two cannot drift apart.
 */
export const LEADERBOARD_PAGE_SIZE = 20;

/**
 * The 1-based leaderboard page a `rank` falls on.
 *
 * Ranks are `RANK()` numbers: tied players share the lowest rank of their
 * group. This is the page of the group's first row, so a tied player whose
 * group straddles a page boundary may sit one page later; the board then
 * still shows them in its own-rank row below the table.
 */
export function leaderboardPageOfRank(rank: number): number {
  return Math.max(1, Math.ceil(rank / LEADERBOARD_PAGE_SIZE));
}
