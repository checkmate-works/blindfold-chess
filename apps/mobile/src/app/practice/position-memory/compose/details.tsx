import { ComposeDetailsScreen } from "../../../../features/position-compose/ComposeDetailsScreen";

/**
 * Position Memory Details (ポジションの記憶の仕上げ): the last of the two steps
 * that write a position-memory problem. Its title, description and tags, and
 * Publish.
 */
export default function MemoryDetailsRoute() {
  return <ComposeDetailsScreen kind="memory" />;
}
