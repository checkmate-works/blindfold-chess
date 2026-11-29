import type { SquareCoord } from './HighlightedBoard';

/**
 * SVG coordinates of the squares on the a1–h8 diagonal (file − rank = 0, the
 * one through d4), shared by the 3kyu guide board and the diagonal-quiz
 * tutorial. Each square: x = fileIndex * 12.5, y = (8 - rank) * 12.5, size 12.5.
 */
export const DIAGONAL_SQUARES: SquareCoord[] = [
  { x: 0, y: 87.5 }, // a1
  { x: 12.5, y: 75 }, // b2
  { x: 25, y: 62.5 }, // c3
  { x: 37.5, y: 50 }, // d4
  { x: 50, y: 37.5 }, // e5
  { x: 62.5, y: 25 }, // f6
  { x: 75, y: 12.5 }, // g7
  { x: 87.5, y: 0 }, // h8
];
