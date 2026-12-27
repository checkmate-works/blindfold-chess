import { flipIndex } from '@blindfold-chess/features/common';
import { FILES, RANKS } from '@blindfold-chess/types';
import type { Square } from '@blindfold-chess/types';

import type { AnnotationColor } from './types';

/**
 * Resolve the annotation color from keyboard modifiers on a pointer event,
 * matching lichess: default green, shift→red, alt→blue, ctrl/meta→yellow.
 *
 * Returned in priority order shift > alt > ctrl so that holding multiple
 * modifiers degrades to a single deterministic color rather than the
 * combination silently picking one. Users learning the shortcuts get a
 * stable mental model.
 */
export function colorFromModifiers(e: {
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}): AnnotationColor {
  if (e.shiftKey) return 'red';
  if (e.altKey) return 'blue';
  if (e.ctrlKey || e.metaKey) return 'yellow';
  return 'green';
}

/**
 * Compute the algebraic square at a pointer position over a rendered
 * board, given the board's bounding rectangle. Returns `null` if the
 * pointer is outside the board.
 *
 * The board is assumed to occupy the rectangle as a true 8×8 grid (no
 * padding / borders consumed by the squares themselves), which matches
 * how `BoardThumbnail` and `BoardLayout` render today. This is the
 * inverse direction of `getSquareVisualCell` in `board-coords.ts`, which
 * consumes a `square` string; both reflect the grid through `flipIndex`.
 */
export function pointerToSquare(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  flipped: boolean
): Square | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  if (x < 0 || x >= rect.width || y < 0 || y >= rect.height) return null;
  const col = Math.min(7, Math.max(0, Math.floor((x / rect.width) * 8)));
  const row = Math.min(7, Math.max(0, Math.floor((y / rect.height) * 8)));
  const fileIndex = flipIndex(col, flipped);
  const rankIndex = flipIndex(row, flipped);
  // rankIndex 0 → rank 8, rankIndex 7 → rank 1
  return `${FILES[fileIndex]}${RANKS[7 - rankIndex]}`;
}
