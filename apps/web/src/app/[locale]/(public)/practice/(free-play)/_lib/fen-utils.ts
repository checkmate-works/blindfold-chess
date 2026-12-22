import { isBlackToMoveFromFen, withSideToMove } from '@blindfold-chess/features/chess-core/fen';

import type { SideToMove } from './board-editor-constants';

/**
 * Swap the side-to-move byte in a FEN string. Returns the input
 * unchanged when the FEN has fewer than the two leading whitespace-
 * separated fields (placement + side) needed to perform the swap.
 */
export function replaceSideToMove(fen: string, side: SideToMove): string {
  return withSideToMove(fen, side);
}

/**
 * Read the side-to-move byte from a FEN string. Defaults to white
 * when the field is missing or malformed.
 */
export function readSideToMove(fen: string): SideToMove {
  return isBlackToMoveFromFen(fen) ? 'b' : 'w';
}
