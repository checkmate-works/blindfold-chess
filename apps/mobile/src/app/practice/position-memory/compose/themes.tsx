import { ComposeThemesScreen } from "../../../../features/position-compose/ComposeThemesScreen";

/**
 * Position Memory Themes (ポジションの記憶のテーマ): the themes a position-memory
 * problem is tagged with.
 */
export default function MemoryThemesRoute() {
  return <ComposeThemesScreen kind="memory" />;
}
