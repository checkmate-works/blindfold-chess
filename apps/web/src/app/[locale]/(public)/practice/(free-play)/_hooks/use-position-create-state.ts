'use client';

import { useRef, useState } from 'react';

import type { ChunkOption } from '@/lib/chunks/types';
import type { ThemeOption } from '@/lib/themes/types';

import type { EditorTab } from '../_lib/board-editor-constants';
import { buildDefaultPracticeTitle } from '../_lib/default-title';
import { normalizeBaselineFen, toSortedIdKey } from '../_lib/dirty-baseline';
import { resolveOptionsByIds } from '../_lib/resolve-options';
import { useFenBoardEditor } from './use-fen-board-editor';
import { useTagSelection } from './use-tag-selection';

/**
 * The part of a fork seed (`?from=<id>`) both create forms read: the source
 * row's position, text and tags. Each form's own seed type adds what only
 * it carries (a puzzle's solution moves, the provenance line's wording).
 */
type CreateForkSeed = {
  sourceId: string;
  fen: string;
  title: string;
  description: string;
  themeIds: string[];
  chunkIds: string[];
};

/**
 * The fields every creation draft stores in common. A form's draft type is a
 * superset of this, so a recovered draft can be handed to `applyDraft` as is
 * and `draftFields()` can be spread into the form's own `writeDraft` payload.
 */
type CommonCreateDraft = {
  fen: string;
  title: string;
  description: string;
  activeTab: EditorTab;
  flipped: boolean;
  themeIds?: string[];
  chunkIds?: string[];
  forkedFromId?: string;
};

type Options = {
  /** Item-kind word that opens the default title, e.g. `"Puzzle"`. */
  titlePrefix: string;
  displayName?: string;
  availableThemes: ThemeOption[];
  availableChunks: ChunkOption[];
  forkSeed?: CreateForkSeed;
  injectedFen?: string;
  injectedChunkIds?: string[];
};

/**
 * The board, tags, title and description of a create form, seeded from a
 * fork, an injected `?fen=` / `?chunk=`, or the default title, together with
 * the baseline the unsaved-changes guard compares them against.
 *
 * The form starts pre-populated — a default title is always present, and a
 * fork seeds every field — so "dirty" means "differs from what the form was
 * seeded with", not "non-empty". Every baseline is captured once on mount:
 * comparing against "empty" would make an untouched `/new` visit dirty (the
 * generated title is non-empty) and trip the guard on the first navigation
 * away.
 *
 * What happens next differs per form — position-memory goes straight to the
 * preview, a puzzle first asks for its solution — so this hook stops at the
 * shared state; each form keeps its own continue/submit step.
 */
export function usePositionCreateState({
  titlePrefix,
  displayName,
  availableThemes,
  availableChunks,
  forkSeed,
  injectedFen,
  injectedChunkIds,
}: Options) {
  // Resolve seed tag IDs into option objects using the loaded catalog.
  // Computed once via useRef so option lookups don't repeat each render.
  const seededThemes = useRef<ThemeOption[]>(
    forkSeed ? resolveOptionsByIds(forkSeed.themeIds, availableThemes) : []
  ).current;
  const seededChunks = useRef<ChunkOption[]>(
    resolveOptionsByIds(
      [...(forkSeed?.chunkIds ?? []), ...(injectedChunkIds ?? [])],
      availableChunks
    )
  ).current;

  // A fork seeds the whole row; an injected `?fen=` seeds only the position.
  const seededFen = forkSeed?.fen ?? injectedFen;
  const board = useFenBoardEditor({ initialFen: seededFen });
  const tags = useTagSelection({ initialThemes: seededThemes, initialChunks: seededChunks });

  // When forking, the source's title carries over verbatim; otherwise the
  // date-based default is used.
  const defaultTitleRef = useRef(
    forkSeed ? forkSeed.title : buildDefaultPracticeTitle(titlePrefix, displayName)
  );
  const defaultDescriptionRef = useRef(forkSeed?.description ?? '');
  const initialThemeIdsRef = useRef(toSortedIdKey(seededThemes));
  const initialChunkIdsRef = useRef(toSortedIdKey(seededChunks));

  const [title, setTitle] = useState(defaultTitleRef.current);
  const [description, setDescription] = useState(defaultDescriptionRef.current);
  // forkedFromId lives in React state (not just the prop) so the lineage
  // survives a `/new?from=X` → next step → "Back to edit" round trip: later
  // visits to `/new` arrive WITHOUT `?from=`, so `forkSeed` is undefined and
  // only the draft remembers the source.
  const [forkedFromId, setForkedFromId] = useState<string | undefined>(forkSeed?.sourceId);

  const seedFen = seededFen ?? '';

  const fieldsChanged =
    title.trim() !== defaultTitleRef.current.trim() ||
    description.trim() !== defaultDescriptionRef.current.trim() ||
    normalizeBaselineFen(board.fenInput) !== normalizeBaselineFen(seedFen) ||
    toSortedIdKey(tags.selectedThemes) !== initialThemeIdsRef.current ||
    toSortedIdKey(tags.selectedChunks) !== initialChunkIdsRef.current;

  /**
   * Restore the shared fields from a recovered draft. Side to move is left to
   * the caller: position-memory derives it from the FEN, while a puzzle
   * stores it separately.
   *
   * Tag IDs are resolved against the loaded catalog so the picker has full
   * option objects to render; IDs no longer in the catalog (e.g. a chunk
   * soft-deleted between draft write and hydration) silently drop. The fork
   * lineage is restored too — otherwise a "Back to edit" round trip would
   * drop `forkedFromId` on the next write.
   */
  function applyDraft(draft: CommonCreateDraft) {
    board.setFenInput(draft.fen);
    board.setBoardFen(draft.fen);
    board.setActiveTab(draft.activeTab);
    board.setFlipped(draft.flipped);
    setTitle(draft.title);
    setDescription(draft.description);
    if (draft.themeIds && draft.themeIds.length > 0) {
      tags.setSelectedThemes(resolveOptionsByIds(draft.themeIds, availableThemes));
    }
    if (draft.chunkIds && draft.chunkIds.length > 0) {
      tags.setSelectedChunks(resolveOptionsByIds(draft.chunkIds, availableChunks));
    }
    if (draft.forkedFromId) {
      setForkedFromId(draft.forkedFromId);
    }
  }

  /** The shared fields of the draft to write when the form moves on. */
  function draftFields(): CommonCreateDraft {
    return {
      fen: board.trimmedFen,
      title,
      description,
      activeTab: board.activeTab,
      flipped: board.flipped,
      themeIds: tags.selectedThemes.map((th) => th.id),
      chunkIds: tags.selectedChunks.map((c) => c.id),
      ...(forkedFromId ? { forkedFromId } : {}),
    };
  }

  return {
    board,
    tags,
    title,
    setTitle,
    description,
    setDescription,
    setForkedFromId,
    /** The position the form was seeded with, `''` when it started empty. */
    seedFen,
    /** Whether a fork or an injected `?fen=` owns the initial state. */
    seeded: Boolean(forkSeed || injectedFen),
    defaultTitle: defaultTitleRef.current,
    defaultDescription: defaultDescriptionRef.current,
    /** Whether any shared field differs from the value it was seeded with. */
    fieldsChanged,
    applyDraft,
    draftFields,
  };
}
