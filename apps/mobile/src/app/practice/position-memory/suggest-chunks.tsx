import { SuggestChunksScreen } from "../../../features/problem-edit-requests/SuggestTagScreens";

/** Suggested PositionMemory Chunks (ポジション記憶に提案するチャンク): pushed from `./suggest`. */
export default function PositionMemorySuggestChunksRoute() {
  return <SuggestChunksScreen kind="memoryPosition" />;
}
