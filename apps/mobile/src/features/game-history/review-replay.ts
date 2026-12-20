import {
  isCheckmateFen,
  replayMoves,
} from "@blindfold-chess/features/chess-core";
import {
  resolveLosingColor,
  resolveTerminationMark,
  type TerminationMark,
} from "@blindfold-chess/features/board-display";
import type { GamePreferences } from "@blindfold-chess/features/game-preferences";
import type { Square } from "@blindfold-chess/types";

import type { ReviewedGame } from "./reviewed-game";

/**
 * What a game's review board changes of the player's own preferences:
 * the last move is always tinted, so stepping through the game shows what
 * moved. Every piece is shown as well, but that is the board's own
 * `finishedView: 'revealed'` (the finished AI game's reveal), not a value
 * laid over here, so the two reviews cannot disagree on what "revealed"
 * covers.
 *
 * A review is read after the game, not played blind: the start-of-game
 * settings and their changes are listed beside it instead. The board's
 * other looks (theme, coordinates) stay the player's.
 */
export const REVIEW_BOARD_PREFERENCES: Partial<GamePreferences> = {
  highlightLastMove: true,
};

/** One position of the replay: ply 0 is the start, ply n follows move n. */
export type ReviewPosition = {
  fen: string;
  lastMove?: { from: Square; to: Square };
};

/**
 * Every position of the game, from its start to the last move that could
 * be played. A stored move list that stops being legal part-way (written by
 * an older build, or edited) ends the replay there, so the board shows as
 * much of the game as it can rather than nothing.
 */
export function reviewPositions(
  game: Pick<ReviewedGame, "moves" | "startingFen">,
): ReviewPosition[] {
  return replayMoves(game.moves, game.startingFen);
}

/** The last ply the replay reaches: the final position. */
export function lastPlyOf(positions: readonly ReviewPosition[]): number {
  return Math.max(positions.length - 1, 0);
}

/**
 * The move-list index of the move that led to `ply` (-1 for the start),
 * which is what `MoveHistory`'s `selectedIndex` takes.
 */
export function moveIndexOfPly(ply: number): number {
  return ply - 1;
}

/** The ply a move-list index leads to, for `MoveHistory`'s `onMovePress`. */
export function plyOfMoveIndex(index: number): number {
  return index + 1;
}

/**
 * The losing king's mark on the finished game's final position, or null
 * anywhere else, for a draw, for a game still being played, and for a game
 * whose moves could not all be replayed (its final position is not on the
 * board).
 *
 * A reviewed game keeps its result but not how it ended, so the kind comes
 * from the position, as on the web: mated if the final position is mate,
 * otherwise someone resigned.
 */
export function reviewTerminationMark(
  game: Pick<ReviewedGame, "result" | "playerColor" | "moves">,
  positions: readonly ReviewPosition[],
  ply: number,
): TerminationMark | null {
  if (game.result === undefined) return null;
  const finalPly = lastPlyOf(positions);
  if (ply !== finalPly || finalPly !== game.moves.length) return null;
  const position = positions[finalPly];
  if (!position) return null;
  return resolveTerminationMark({
    fen: position.fen,
    losingColor: resolveLosingColor(game.result, game.playerColor),
    isCheckmate: isCheckmateFen(position.fen),
  });
}
