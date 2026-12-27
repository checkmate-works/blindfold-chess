import { getSquareVisualCell } from '@/app/_components/chess/board-coords';
import { ANNOTATION_STYLE, arrowOutline } from '@blindfold-chess/features/board-annotations';
import { boardAnnotationColors } from '@blindfold-chess/ui';

import type { Arrow, BoardAnnotations, Circle } from './types';

const SVG_SIZE = 80; // 10 units per square
const SQ = 10;
const TENTH = SQ / 10;

function squareCenter(square: string, flipped: boolean): { x: number; y: number } {
  const { col, row } = getSquareVisualCell(square, flipped);
  return { x: col * SQ + SQ / 2, y: row * SQ + SQ / 2 };
}

function ArrowShape({ arrow, flipped }: { arrow: Arrow; flipped: boolean }) {
  const d = arrowOutline(squareCenter(arrow.from, flipped), squareCenter(arrow.to, flipped), TENTH);
  if (!d) return null;
  const color = boardAnnotationColors[arrow.color];
  return (
    <path
      d={d}
      fill={color}
      stroke={color}
      strokeWidth={ANNOTATION_STYLE.arrowLineWidth * TENTH}
      strokeLinejoin="round"
      strokeLinecap="round"
      opacity={ANNOTATION_STYLE.arrowOpacity}
    />
  );
}

function CircleShape({ circle, flipped }: { circle: Circle; flipped: boolean }) {
  const { x, y } = squareCenter(circle.square, flipped);
  const color = boardAnnotationColors[circle.color];
  return (
    <circle
      cx={x}
      cy={y}
      r={ANNOTATION_STYLE.circleRadius * TENTH}
      fill="none"
      stroke={color}
      strokeWidth={ANNOTATION_STYLE.circleStrokeWidth * TENTH}
      opacity={ANNOTATION_STYLE.circleOpacity}
    />
  );
}

type Props = {
  annotations: BoardAnnotations;
  flipped?: boolean;
};

/**
 * Pure SVG overlay that draws arrows and circles on top of a chess board.
 * Renders as a Server Component (no `'use client'`, no hooks, no state).
 *
 * Must be placed inside a `position: relative` parent that contains the
 * board itself; the overlay is absolutely positioned to fill that parent
 * and `pointer-events: none` so it never blocks board interactions.
 *
 * The viewBox is 8x8 squares scaled to 80 units (10 per square) so that
 * arrow/circle stroke widths are clean fractions of a square.
 *
 * @param annotations.arrows Arrows to draw. Skipped if `from === to`.
 * @param annotations.circles Circles to draw on each named square.
 * @param flipped When true, the board is drawn from Black's perspective.
 *   The overlay flips its mapping accordingly so square names like `e4`
 *   land on the correct visual cell.
 */
export function BoardAnnotationOverlay({ annotations, flipped = false }: Props) {
  const { arrows, circles } = annotations;
  if (arrows.length === 0 && circles.length === 0) return null;

  return (
    <svg
      className="absolute inset-0 w-full h-full pointer-events-none"
      viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {arrows.map((arrow, i) => (
        <ArrowShape key={`a-${i}`} arrow={arrow} flipped={flipped} />
      ))}
      {circles.map((circle, i) => (
        <CircleShape key={`c-${i}`} circle={circle} flipped={flipped} />
      ))}
    </svg>
  );
}
