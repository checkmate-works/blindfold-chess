import { StaticBoard } from "./StaticBoard";
import { useFenSquares } from "./use-fen-squares";

/** The side of a list row's board, in points. */
export const BOARD_THUMB_SIZE = 56;

/**
 * A position as a list row's leading picture — the board with its pieces,
 * no coordinates — as the web's list cards lead with one. The puzzle list
 * and the featured position-memory problems use it, so the two lists of
 * curated positions read the same.
 */
export function BoardThumb({ fen }: { fen: string }) {
  const renderSquare = useFenSquares(fen);
  return (
    <StaticBoard
      maxSize={BOARD_THUMB_SIZE}
      horizontalInset={0}
      showCoordinates={false}
      renderSquare={renderSquare}
    />
  );
}
