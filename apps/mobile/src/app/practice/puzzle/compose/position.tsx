import { ComposePositionScreen } from "../../../../features/position-compose/ComposePositionScreen";

/**
 * Puzzle Composer (パズルを作る): the first of the three steps that write a
 * puzzle, the position it starts from. Then `./solution` and `./details`.
 */
export default function PuzzleComposePositionRoute() {
  return <ComposePositionScreen kind="puzzle" />;
}
