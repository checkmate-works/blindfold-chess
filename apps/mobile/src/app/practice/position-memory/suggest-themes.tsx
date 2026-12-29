import { SuggestThemesScreen } from "../../../features/problem-edit-requests/SuggestTagScreens";

/** Suggested PositionMemory Themes (ポジション記憶に提案するテーマ): pushed from `./suggest`. */
export default function PositionMemorySuggestThemesRoute() {
  return <SuggestThemesScreen kind="memoryPosition" />;
}
