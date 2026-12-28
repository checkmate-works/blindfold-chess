import { ComposeChunksScreen } from "../../../../features/position-compose/ComposeChunksScreen";

/**
 * Position Memory Chunks (ポジションの記憶のチャンク): the chunks a
 * position-memory problem is linked to.
 */
export default function MemoryChunksRoute() {
  return <ComposeChunksScreen kind="memory" />;
}
