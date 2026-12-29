import { useLocalSearchParams } from "expo-router";

import { Screen } from "../../components";
import type { OwnProblemKind } from "../own-problems/own-problems-api";
import { ChunkPicker } from "../position-compose/ChunkPicker";
import { ThemePicker } from "../position-compose/ThemePicker";
import { ProblemEditRequestsSignUpOffer } from "./ProblemEditRequestsSignUpOffer";
import { updateSuggestionDraft, useSuggestionDraft } from "./suggestion-draft";

/**
 * Suggested Themes (提案するテーマ) and Suggested Chunks (提案するチャンク):
 * the two screens the suggestion form pushes to choose what to add, the same
 * pickers as when a problem is written. A tap is kept at once in the
 * suggestion being made, and Back returns to the form; the tags the problem
 * already has are not offered.
 *
 * Opened with no suggestion being made for the problem (a link straight to
 * the screen), there is nothing to choose for and the screen stays empty.
 */
export function SuggestThemesScreen({ kind }: { kind: OwnProblemKind }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const key = `${kind}|${id}`;
  const draft = useSuggestionDraft(key);
  if (draft === null) return <Screen edges={["bottom"]}>{null}</Screen>;
  return (
    <ThemePicker
      selected={draft.themeIds}
      onChange={(themeIds) => updateSuggestionDraft(key, { themeIds })}
      excludedIds={draft.excludedThemeIds}
    />
  );
}

export function SuggestChunksScreen({ kind }: { kind: OwnProblemKind }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const key = `${kind}|${id}`;
  const draft = useSuggestionDraft(key);
  return (
    <ChunkPicker
      selected={draft?.chunkIds ?? null}
      onChange={(chunkIds) => updateSuggestionDraft(key, { chunkIds })}
      excludedIds={draft?.excludedChunkIds}
      signUpOffer={<ProblemEditRequestsSignUpOffer />}
    />
  );
}
