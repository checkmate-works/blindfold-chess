import {
  fullmoveNumberFromFen,
  isBlackToMoveFromFen,
} from "../chess-core/fen-pure";
import {
  computeMoveNumber,
  formatMoveAnchor,
  sideAtPly,
} from "../chess-core/move-numbering";
import type { Side } from "@blindfold-chess/types";

/**
 * Parse FEN metadata to determine starting side and move number.
 */
export function parseFenMeta(fen: string | undefined | null): {
  startsAsBlack: boolean;
  startMoveNumber: number;
} {
  if (!fen) {
    return { startsAsBlack: false, startMoveNumber: 1 };
  }

  return {
    startsAsBlack: isBlackToMoveFromFen(fen),
    startMoveNumber: fullmoveNumberFromFen(fen),
  };
}

/**
 * Determine which side made the move at the given index, considering the starting FEN.
 * Returns 'white' or 'black'.
 */
export function getMovingSide(
  moveIndex: number,
  startingFen?: string | null,
): Side {
  return sideAtPly(moveIndex, parseFenMeta(startingFen).startsAsBlack);
}

/**
 * Moves as one line of text, numbered as a score sheet is:
 * `1. e4 e5 2. Nf3`. From a position with Black to move the line opens with
 * the three-dot form (`12... Kg7 13. Qh5`), and the numbers go on from that
 * position's move counter.
 *
 * @param startingFen - The position the moves start from; `null` for the
 *   standard one. A FEN without its side or counter reads as White to move
 *   at move 1.
 */
export function formatNumberedMoves(
  moves: readonly string[],
  startingFen: string | null | undefined,
): string {
  const { startsAsBlack, startMoveNumber } = parseFenMeta(startingFen);
  return moves
    .map((san, index) => {
      const { moveNumber, isWhiteMove } = computeMoveNumber(
        index,
        startsAsBlack,
        startMoveNumber,
      );
      return isWhiteMove || index === 0
        ? `${formatMoveAnchor(moveNumber, isWhiteMove)} ${san}`
        : san;
    })
    .join(" ");
}

/**
 * Count how many moves belong to a given side up to (and including) `upToIndex`.
 * Useful for mapping moves array indices to operation log indices.
 *
 * `fromIndex` skips a seeded setup prefix ({@link Game.setupPlies}): those
 * moves were pre-played at setup and have no operation-log entry, so callers
 * mapping to log indices must not count them.
 */
export function countPlayerMoves(
  upToIndex: number,
  playerSide: Side,
  startingFen?: string | null,
  fromIndex = 0,
): number {
  let count = 0;
  for (let i = Math.max(0, fromIndex); i <= upToIndex; i++) {
    if (getMovingSide(i, startingFen) === playerSide) count++;
  }
  return count;
}
