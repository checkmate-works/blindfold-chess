/**
 * A challenge leaderboard's name as both apps write it: the practice's name,
 * and for a module with more than one board the board's setting after a
 * middle dot ("Legal Moves · Knight"). A module with a single board (its key
 * is `default`) is named by the practice alone.
 *
 * The names themselves come from each app's translations; this fixes only
 * how they are put together, so a board reads the same in the list, on its
 * own page and in the page title on either app.
 *
 * @param practiceName - The practice's display name.
 * @param keyName - The board's setting ("Knight"), or `null` for a module
 *   with a single board.
 */
export function leaderboardBoardTitle(
  practiceName: string,
  keyName: string | null,
): string {
  return keyName === null ? practiceName : `${practiceName} · ${keyName}`;
}
