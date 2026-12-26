import { StyleSheet } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { boardAnnotationColors } from "@blindfold-chess/ui";

import { squareCentre } from "../guides/visual-aids/geometry";
import type { BoardAnnotations } from "./chunks-api";

/**
 * The marks' sizes in the layer's 0–100 space (a square is 12.5 wide): the
 * proportions of the web's `BoardAnnotationOverlay`, which draws in a space
 * of 10 per square.
 */
const UNIT = 1.25;
const ARROW_LINE_WIDTH = 1.4 * UNIT;
const ARROW_HEAD_LENGTH = 3.6 * UNIT;
const ARROW_HEAD_HALF_WIDTH = 2.2 * UNIT;
/** How far out of the source square's centre an arrow starts. */
const ARROW_START_OFFSET = 1.0 * UNIT;
const CIRCLE_RADIUS = 4.5 * UNIT;
const CIRCLE_STROKE_WIDTH = 0.8 * UNIT;
const ARROW_OPACITY = 0.85;
const CIRCLE_OPACITY = 0.9;

/**
 * The outline of an arrow from the centre of `from` to the centre of `to`:
 * a line to the base of the head, then the head's triangle. `null` for an
 * arrow that goes nowhere.
 */
export function arrowPath(from: string, to: string): string | null {
  const start = squareCentre(from);
  const end = squareCentre(to);
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  if (length === 0) return null;
  const ux = (end.x - start.x) / length;
  const uy = (end.y - start.y) / length;
  const sx = start.x + ux * ARROW_START_OFFSET;
  const sy = start.y + uy * ARROW_START_OFFSET;
  const baseX = end.x - ux * ARROW_HEAD_LENGTH;
  const baseY = end.y - uy * ARROW_HEAD_LENGTH;
  const leftX = baseX - uy * ARROW_HEAD_HALF_WIDTH;
  const leftY = baseY + ux * ARROW_HEAD_HALF_WIDTH;
  const rightX = baseX + uy * ARROW_HEAD_HALF_WIDTH;
  const rightY = baseY - ux * ARROW_HEAD_HALF_WIDTH;
  return `M ${sx} ${sy} L ${baseX} ${baseY} L ${leftX} ${leftY} L ${end.x} ${end.y} L ${rightX} ${rightY} L ${baseX} ${baseY} Z`;
}

/**
 * The arrows and circles a chunk's author drew over its position, as the
 * overlay of a `StaticBoard` of `size` points seen from White's side.
 */
export function BoardAnnotationLayer({
  annotations: { arrows, circles },
  size,
}: {
  annotations: BoardAnnotations;
  size: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    >
      {arrows.map((arrow, i) => {
        const d = arrowPath(arrow.from, arrow.to);
        const color = boardAnnotationColors[arrow.color];
        return d === null ? null : (
          <Path
            key={`a-${i}`}
            d={d}
            fill={color}
            stroke={color}
            strokeWidth={ARROW_LINE_WIDTH}
            strokeLinejoin="round"
            strokeLinecap="round"
            opacity={ARROW_OPACITY}
          />
        );
      })}
      {circles.map((circle, i) => {
        const { x, y } = squareCentre(circle.square);
        return (
          <Circle
            key={`c-${i}`}
            cx={x}
            cy={y}
            r={CIRCLE_RADIUS}
            fill="none"
            stroke={boardAnnotationColors[circle.color]}
            strokeWidth={CIRCLE_STROKE_WIDTH}
            opacity={CIRCLE_OPACITY}
          />
        );
      })}
    </Svg>
  );
}
