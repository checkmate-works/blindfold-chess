import { useSyncExternalStore } from "react";

/**
 * The tags being chosen for one suggestion, between the form and the two
 * screens it pushes to choose them (themes, chunks).
 *
 * It lives outside the screens because three of them share it and the
 * pickers are routes of their own, as in the screens that write a problem.
 * Unlike a problem being written it is never saved: a suggestion is a few
 * taps, so one left half-made is simply started again. The form starts a
 * fresh one each time it opens (`startSuggestionDraft`), which is also what
 * keeps a choice made for one problem from being sent on another: the
 * pickers and the form use the draft only while its `key` is theirs.
 *
 * `excludedThemeIds` and `excludedChunkIds` are the tags the problem already
 * has. The pickers leave them out, since proposing one would add nothing.
 */
export type SuggestionDraft = {
  /** The problem the suggestion is for: its kind and id. */
  readonly key: string;
  readonly themeIds: readonly string[];
  readonly chunkIds: readonly string[];
  readonly excludedThemeIds: readonly string[];
  readonly excludedChunkIds: readonly string[];
};

let draft: SuggestionDraft | null = null;
const listeners = new Set<() => void>();

function set(next: SuggestionDraft | null) {
  draft = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Starts an empty suggestion for `key`, dropping whatever was chosen. */
export function startSuggestionDraft(
  key: string,
  excluded: { themeIds: readonly string[]; chunkIds: readonly string[] },
): void {
  set({
    key,
    themeIds: [],
    chunkIds: [],
    excludedThemeIds: excluded.themeIds,
    excludedChunkIds: excluded.chunkIds,
  });
}

/** Changes the tags chosen, when the draft is still the one for `key`. */
export function updateSuggestionDraft(
  key: string,
  change: { themeIds?: readonly string[]; chunkIds?: readonly string[] },
): void {
  if (draft?.key === key) set({ ...draft, ...change });
}

export function clearSuggestionDraft(key: string): void {
  if (draft?.key === key) set(null);
}

/** The suggestion for `key`, or `null` when none is being made for it. */
export function useSuggestionDraft(key: string): SuggestionDraft | null {
  const current = useSyncExternalStore(
    subscribe,
    () => draft,
    () => draft,
  );
  return current?.key === key ? current : null;
}
