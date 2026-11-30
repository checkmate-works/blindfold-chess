import type { HelpVisuals } from "../../help/HelpSheet";
import { DiagonalBoard } from "./DiagonalBoard";

/**
 * The square both pages explain ("the green squares are the diagonal
 * through d4"): the run's answer board, one line at a time.
 */
const EXAMPLE_SQUARE = "d4";

/** The diagonal quiz help pictures, by page (`HelpSheet`'s `visuals`). */
export const DIAGONAL_QUIZ_HELP_VISUALS: HelpVisuals = {
  step_diagonal: <DiagonalBoard square={EXAMPLE_SQUARE} lines="diagonal" />,
  step_antiDiagonal: (
    <DiagonalBoard square={EXAMPLE_SQUARE} lines="antiDiagonal" />
  ),
};
