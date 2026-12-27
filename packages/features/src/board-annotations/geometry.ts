/**
 * The sizes and opacities of the marks over a board. Lengths are in tenths
 * of a square's side, so a drawing space multiplies them by its own tenth.
 */
export const ANNOTATION_STYLE = {
  arrowLineWidth: 1.4,
  arrowOpacity: 0.85,
  circleRadius: 4.5,
  circleStrokeWidth: 0.8,
  circleOpacity: 0.9,
} as const;

const ARROW_HEAD_LENGTH = 3.6;
const ARROW_HEAD_HALF_WIDTH = 2.2;
/** How far out of the source square's centre an arrow starts. */
const ARROW_START_OFFSET = 1;

type Point = { readonly x: number; readonly y: number };

/**
 * The SVG path of an arrow between two square centres: a line to the base of
 * the head, then the head's triangle with its tip on `end`. `null` for an
 * arrow that goes nowhere.
 *
 * @param tenth - A tenth of a square's side in the drawing space.
 */
export function arrowOutline(
  start: Point,
  end: Point,
  tenth: number,
): string | null {
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  if (length === 0) return null;
  const ux = (end.x - start.x) / length;
  const uy = (end.y - start.y) / length;
  const offset = ARROW_START_OFFSET * tenth;
  const headLength = ARROW_HEAD_LENGTH * tenth;
  const halfWidth = ARROW_HEAD_HALF_WIDTH * tenth;
  const sx = start.x + ux * offset;
  const sy = start.y + uy * offset;
  const baseX = end.x - ux * headLength;
  const baseY = end.y - uy * headLength;
  const leftX = baseX - uy * halfWidth;
  const leftY = baseY + ux * halfWidth;
  const rightX = baseX + uy * halfWidth;
  const rightY = baseY - ux * halfWidth;
  return `M ${sx} ${sy} L ${baseX} ${baseY} L ${leftX} ${leftY} L ${end.x} ${end.y} L ${rightX} ${rightY} L ${baseX} ${baseY} Z`;
}
