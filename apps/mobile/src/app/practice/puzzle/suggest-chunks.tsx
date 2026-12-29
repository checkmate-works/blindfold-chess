import { SuggestChunksScreen } from "../../../features/problem-edit-requests/SuggestTagScreens";

/** Suggested Puzzle Chunks (パズルに提案するチャンク): pushed from `./suggest`. */
export default function PuzzleSuggestChunksRoute() {
  return <SuggestChunksScreen kind="puzzle" />;
}
