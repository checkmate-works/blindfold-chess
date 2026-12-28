import { isBlackToMoveFromFen, withSideToMove } from '@blindfold-chess/features/chess-core/fen';

import type { SideToMove } from './board-editor-constants';

/**
 * Swap the side-to-move byte in a FEN string. When the side changes, the
 * en-passant target is dropped: it was left by the double step of the side
 * that has just moved, and no FEN is legal with the other side's. Returns the input
 * unchanged when the FEN has fewer than the two leading whitespace-
 * separated fields (placement + side) needed to perform the swap.
 */
export function replaceSideToMove(fen: string, side: SideToMove): string {
  const replaced = withSideToMove(fen, side);
  if (readSideToMove(fen) === side) return replaced;
  const fields = replaced.split(' ');
  if (fields.length > 3) fields[3] = '-';
  return fields.join(' ');
}

/**
 * Read the side-to-move byte from a FEN string. Defaults to white
 * when the field is missing or malformed.
 */
export function readSideToMove(fen: string): SideToMove {
  return isBlackToMoveFromFen(fen) ? 'b' : 'w';
}
