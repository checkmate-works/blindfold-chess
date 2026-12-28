'use client';

import { useEffect, useRef, useState } from 'react';

import { validateFenStructure } from '@blindfold-chess/features/chess-core';
import { EMPTY_BOARD_FEN } from '@blindfold-chess/features/chess-core/fen';
import type { PositionDraftPayload } from '@blindfold-chess/features/position-draft';

import type { ChunkOption } from '@/lib/chunks/types';
import type { ThemeOption } from '@/lib/themes/types';

import type { EditorTab } from '../_lib/board-editor-constants';
import { buildDefaultPracticeTitle } from '../_lib/default-title';
import { normalizeBaselineFen, toSortedIdKey } from '../_lib/dirty-baseline';
import { readSideToMove } from '../_lib/fen-utils';
import { resolveOptionsByIds } from '../_lib/resolve-options';
import { useFenBoardEditor } from './use-fen-board-editor';
import { useTagSelection } from './use-tag-selection';

/**
 * The part of a fork seed (`?from=<id>`) both create forms read: the source
 * row's position, text and tags. Each form's own seed type adds what only
 * it carries (a puzzle's solution moves, the provenance line's wording).
 */
export type CreateForkSeed = {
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
  /**
   * A saved draft reopened with `?draft=<id>`. It seeds every shared field,
   * fork lineage included; the page never passes it together with the other
   * seeds.
   */
  draftSeed?: { payload: PositionDraftPayload };
};

/**
 * How a draft's FEN text seeds the board editor. A draft keeps whatever was
 * in the FEN box when it was saved, which may be half-typed text: only a
 * structurally valid FEN may become the board itself; anything else
 * is restored as text over an empty board so the author can finish typing.
 */
function boardSeedForDraftFen(fen: string): {
  initialFen: string | undefined;
  text: string | null;
} {
  const trimmed = fen.trim();
  if (trimmed === '') return { initialFen: undefined, text: null };
  if (validateFenStructure(trimmed).ok) return { initialFen: trimmed, text: null };
  return { initialFen: undefined, text: fen };
}

/**
 * The board, tags, title and description of a create form, seeded from a
 * saved draft (`?draft=`), a fork, an injected `?fen=` / `?chunk=`, or the
 * default title, together with the baseline the unsaved-changes guard
 * compares them against while the form is not attached to a saved draft.
 *
 * The form starts pre-populated — a default title is always present, and a
 * fork seeds every field — so "dirty" means "differs from what the form was
 * seeded with", not "non-empty". Every baseline is captured once on mount:
 * comparing against "empty" would make an untouched `/new` visit dirty (the
 * generated title is non-empty) and trip the guard on the first navigation
 * away.
 *
 * What happens next differs per form — position-memory goes straight to the
 * details step, a puzzle first asks for its solution — so this hook stops at the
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
  draftSeed,
}: Options) {
  // Every seed is read once, on mount: a later prop (the page re-rendering
  // after the URL gained `?draft=<id>`) must not reset what is being edited.
  const draftPayload = useRef(draftSeed?.payload).current;

  // Resolve seed tag IDs into option objects using the loaded catalog.
  // Computed once via useRef so option lookups don't repeat each render.
  const seededThemes = useRef<ThemeOption[]>(
    draftPayload
      ? resolveOptionsByIds(draftPayload.themeIds, availableThemes)
      : forkSeed
        ? resolveOptionsByIds(forkSeed.themeIds, availableThemes)
        : []
  ).current;
  const seededChunks = useRef<ChunkOption[]>(
    resolveOptionsByIds(
      draftPayload
        ? draftPayload.chunkIds
        : [...(forkSeed?.chunkIds ?? []), ...(injectedChunkIds ?? [])],
      availableChunks
    )
  ).current;

  // A draft or a fork seeds the whole row; an injected `?fen=` seeds only
  // the position.
  const draftBoardSeed = useRef(
    draftPayload ? boardSeedForDraftFen(draftPayload.fen) : null
  ).current;
  const seededFen = draftBoardSeed ? draftBoardSeed.initialFen : (forkSeed?.fen ?? injectedFen);
  const board = useFenBoardEditor({ initialFen: seededFen });
  const tags = useTagSelection({ initialThemes: seededThemes, initialChunks: seededChunks });

  // A draft's unfinished FEN text goes back into the FEN box (the editor
  // can only start from a board-shaped FEN), before anything compares the
  // content against what the server has.
  const { setFenInput } = board;
  useEffect(() => {
    if (draftBoardSeed?.text != null) setFenInput(draftBoardSeed.text);
  }, [draftBoardSeed, setFenInput]);

  // A draft or a fork carries its title over verbatim; otherwise the
  // date-based default is used.
  const defaultTitleRef = useRef(
    draftPayload
      ? draftPayload.title
      : forkSeed
        ? forkSeed.title
        : buildDefaultPracticeTitle(titlePrefix, displayName)
  );
  const defaultDescriptionRef = useRef(draftPayload?.description ?? forkSeed?.description ?? '');
  const initialThemeIdsRef = useRef(toSortedIdKey(seededThemes));
  const initialChunkIdsRef = useRef(toSortedIdKey(seededChunks));

  const [title, setTitle] = useState(defaultTitleRef.current);
  const [description, setDescription] = useState(defaultDescriptionRef.current);
  // forkedFromId lives in React state (not just the prop) so the lineage
  // survives a `/new?from=X` → next step → "Back to edit" round trip: later
  // visits to `/new` arrive WITHOUT `?from=`, so `forkSeed` is undefined and
  // only the draft remembers the source.
  const [forkedFromId, setForkedFromId] = useState<string | undefined>(
    draftPayload ? (draftPayload.forkedFromId ?? undefined) : forkSeed?.sourceId
  );

  const seedFen = draftBoardSeed ? (draftBoardSeed.text ?? seededFen ?? '') : (seededFen ?? '');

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

  /**
   * Replace every shared field with a server draft's content: the device's
   * newer copy of the draft, or content restored from a save that never
   * reached the server. Unlike `applyDraft`, empty tags and a missing fork
   * clear what is there, because the payload is the whole content, not a
   * partial restore over defaults. Tags are resolved against the catalog
   * like everywhere else; the editor's tab and orientation are left alone.
   */
  function applyPayload(payload: PositionDraftPayload) {
    const seed = boardSeedForDraftFen(payload.fen);
    board.setFenInput(seed.text ?? seed.initialFen ?? '');
    board.setBoardFen(seed.initialFen ?? EMPTY_BOARD_FEN);
    board.setSideToMove(seed.initialFen ? readSideToMove(seed.initialFen) : 'w');
    setTitle(payload.title);
    setDescription(payload.description);
    tags.setSelectedThemes(resolveOptionsByIds(payload.themeIds, availableThemes));
    tags.setSelectedChunks(resolveOptionsByIds(payload.chunkIds, availableChunks));
    setForkedFromId(payload.forkedFromId ?? undefined);
  }

  /**
   * The editor's current content as a server draft payload. `fen` is the
   * FEN box's trimmed text, exactly what "continue" would validate, so a
   * half-typed position is kept as typed. Each form adds what only it has
   * (a puzzle's solution).
   */
  function contentPayload(solution: PositionDraftPayload['solution']): PositionDraftPayload {
    return {
      version: 1,
      fen: board.trimmedFen,
      title,
      description,
      themeIds: tags.selectedThemes.map((th) => th.id),
      chunkIds: tags.selectedChunks.map((c) => c.id),
      forkedFromId: forkedFromId ?? null,
      solution,
    };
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
    /** The fork lineage the content carries, if any. */
    forkedFromId,
    /** Whether a draft, a fork or an injected `?fen=` owns the initial state. */
    seeded: Boolean(draftPayload || forkSeed || injectedFen),
    defaultTitle: defaultTitleRef.current,
    defaultDescription: defaultDescriptionRef.current,
    /** Whether any shared field differs from the value it was seeded with. */
    fieldsChanged,
    applyDraft,
    applyPayload,
    contentPayload,
    draftFields,
  };
}
