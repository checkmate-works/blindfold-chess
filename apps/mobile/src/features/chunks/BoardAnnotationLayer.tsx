import { StyleSheet } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import {
  ANNOTATION_STYLE,
  arrowOutline,
} from "@blindfold-chess/features/board-annotations";
import { boardAnnotationColors } from "@blindfold-chess/ui";

import { squareCentre } from "../guides/visual-aids/geometry";
import type { BoardAnnotations } from "./chunks-api";

/** A tenth of a square in the layer's 0–100 space, where a square is 12.5 wide. */
const TENTH = 1.25;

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
        const d = arrowOutline(
          squareCentre(arrow.from),
          squareCentre(arrow.to),
          TENTH,
        );
        const color = boardAnnotationColors[arrow.color];
        return d === null ? null : (
          <Path
            key={`a-${i}`}
            d={d}
            fill={color}
            stroke={color}
            strokeWidth={ANNOTATION_STYLE.arrowLineWidth * TENTH}
            strokeLinejoin="round"
            strokeLinecap="round"
            opacity={ANNOTATION_STYLE.arrowOpacity}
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
            r={ANNOTATION_STYLE.circleRadius * TENTH}
            fill="none"
            stroke={boardAnnotationColors[circle.color]}
            strokeWidth={ANNOTATION_STYLE.circleStrokeWidth * TENTH}
            opacity={ANNOTATION_STYLE.circleOpacity}
          />
        );
      })}
    </Svg>
  );
}
