import { StaticBoard } from "../../components";
import { useFenSquares } from "../../components/use-fen-squares";
import { BoardAnnotationLayer } from "./BoardAnnotationLayer";
import type { BoardAnnotations } from "./chunks-api";

/** The widest the board of a chunk's page gets, in points. */
export const CHUNK_BOARD_MAX_SIZE = 360;

/**
 * A chunk's representative position from White's side, with the arrows and
 * circles its author drew over it on the web. The position may hold no
 * kings: it illustrates a pattern, it is not a game.
 *
 * The marks are only drawn here. The app has no tool to draw them yet, and
 * an edit made in the app leaves them as they are (`updateChunk`).
 */
export function ChunkBoard({
  fen,
  annotations,
  horizontalInset,
  testID,
}: {
  fen: string;
  annotations: BoardAnnotations;
  /** As `StaticBoard`'s: what the screen's padding takes off the width. */
  horizontalInset: number;
  testID?: string;
}) {
  const renderSquare = useFenSquares(fen);
  const { arrows, circles } = annotations;
  const marked = arrows.length > 0 || circles.length > 0;
  return (
    <StaticBoard
      maxSize={CHUNK_BOARD_MAX_SIZE}
      horizontalInset={horizontalInset}
      renderSquare={renderSquare}
      renderOverlay={
        marked
          ? (size) => (
              <BoardAnnotationLayer annotations={annotations} size={size} />
            )
          : undefined
      }
      testID={testID}
    />
  );
}
