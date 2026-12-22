/**
 * The page of a published game, opened at the move `moveIndex` (0-based, as in
 * `games.moves` and `game_chunks.ply`). The replay reads the fragment as the
 * number of half-moves played, counted from 1, and shows the overview board
 * when it is out of range.
 */
export function sharedGameMovePath(gameId: string, moveIndex: number): string {
  return `/games/shared/${gameId}#${moveIndex + 1}`;
}
