import { ComposePositionScreen } from "../../../../features/position-compose/ComposePositionScreen";

/**
 * Position Memory Composer (ポジションの記憶の問題を作る): the first of the two
 * steps that write a position-memory problem, the position to remember. Then
 * `./details`.
 */
export default function MemoryComposePositionRoute() {
  return <ComposePositionScreen kind="memory" />;
}
