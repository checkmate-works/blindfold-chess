import { SuggestThemesScreen } from "../../../features/problem-edit-requests/SuggestTagScreens";

/** Suggested Puzzle Themes (パズルに提案するテーマ): pushed from `./suggest`. */
export default function PuzzleSuggestThemesRoute() {
  return <SuggestThemesScreen kind="puzzle" />;
}
