'use client';

import { useEffect, useState } from 'react';

import { useSearchParams } from 'next/navigation';

import { useUnsavedChanges } from '@/_hooks/useUnsavedChanges';
import { FormErrorBanner, LocalizedUnsavedChangesDialog } from '@/app/_components';
import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { ChunkOption } from '@/lib/chunks/types';
import type { PositionKind } from '@/lib/positions/kind';
import type { ThemeOption } from '@/lib/themes/types';

import { ConfirmationModal } from '@/app/[locale]/_components/ConfirmationModal';
import { DraftRestoredBanner } from '@/app/[locale]/_components/DraftRestoredBanner';

import { usePositionCreateState } from '../../_hooks/use-position-create-state';
import { usePositionDraftHydration } from '../../_hooks/use-position-draft-hydration';
import { usePuzzlePositionStep } from '../_hooks/use-puzzle-position-step';
import { clearDraft, readDraft, writeDraft } from '../_lib/draft-storage';
import type { PuzzleDraftV1 } from '../_lib/draft-storage';
import { stringArraysEqual } from '../_lib/string-arrays-equal';
import { PositionChangedModal } from './PositionChangedModal';
import { PuzzlePositionFields } from './PuzzlePositionFields';
import { PuzzleStepIndicator } from './PuzzleStepIndicator';

/**
 * Seed payload when the form is opened via `?from=<id>` on the new page.
 * The author's display name is intentionally ignored when this is present:
 * forks copy the source's title verbatim (GitHub-style — repo name carries
 * over) and the user can edit before submitting. `themeIds` / `chunkIds`
 * are resolved against `availableThemes` / `availableChunks` the same way
 * draft hydration does.
 */
export type PuzzleForkSeed = {
  sourceId: string;
  sourceTitle: string;
  /** The source row's own kind — 'memory' when this puzzle was created from
   * a position-memory entry ("Create puzzle from here"). Picks the provenance
   * line's wording (which avoids the word "fork" for that relationship) and
   * routes its link to the source's own detail page. */
  sourceType: PositionKind;
  fen: string;
  title: string;
  description: string;
  moves: string[];
  notes: string[];
  themeIds: string[];
  chunkIds: string[];
};

type Props = {
  /**
   * Author's display name used to seed the default title as
   * `Puzzle YYYY-MM-DD - <displayName>`. When omitted (e.g., in tests),
   * the title starts empty. When passed as an empty string (no profile
   * displayName/username), the date-only fallback `Puzzle YYYY-MM-DD`
   * is used.
   */
  displayName?: string;
  /**
   * Skip the unsaved-changes navigation guard. Used when the form is
   * rendered behind a guest sign-up overlay: the guest cannot submit, so
   * any "dirty" state (e.g. a draft hydrated from a previous logged-in
   * session) is not theirs to lose, and the guard would otherwise block
   * the sign-up CTA click with a modal that makes no sense in context.
   */
  disableUnsavedGuard?: boolean;
  /**
   * Theme + chunk catalog for the tag picker. Loaded server-side so the
   * picker can render immediately without an extra round-trip and so
   * draft hydration can resolve persisted IDs to display labels.
   */
  availableThemes?: ThemeOption[];
  availableChunks?: ChunkOption[];
  /**
   * Fork-source data when the form is opened via `?from=<id>`. When
   * present, every field is seeded from the source row, the default-title
   * generator is bypassed, and draft hydration is skipped (an unrelated
   * leftover draft would silently overwrite the fork's initial state
   * otherwise). `sourceId` rides through `writeDraft` as `forkedFromId`
   * and is re-validated server-side at create time.
   */
  forkSeed?: PuzzleForkSeed;
  /**
   * Seed the board position when opened via `?fen=` (e.g. "create a puzzle
   * from this game position"). Validated server-side. `forkSeed` wins if
   * both are present; like a fork, an injected seed skips draft hydration.
   */
  injectedFen?: string;
  /**
   * Optional draft solution (SAN moves) to accompany `injectedFen` — e.g.
   * the game's actual continuation seeded as the first solution move. Each
   * move is already validated legal from `injectedFen` server-side.
   */
  injectedSolution?: string[];
  /**
   * Seed the chunk tag picker (e.g. "add a puzzle for this chunk", passed
   * via `?chunk=<slug-or-id>` and resolved server-side). Merged with any
   * fork-seeded chunks rather than overridden by them.
   */
  injectedChunkIds?: string[];
};

export function CreatePuzzlePositionForm({
  displayName,
  disableUnsavedGuard = false,
  availableThemes = [],
  availableChunks = [],
  forkSeed,
  injectedFen,
  injectedSolution,
  injectedChunkIds,
}: Props = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations('practice.puzzle.create');

  // Set by the solution step's Back button (`?resumed=1`) to distinguish
  // "the user just navigated back within this authoring session" from a
  // genuine cold `/new` hit with a leftover draft — only the latter should
  // show the "Continuing from a previous draft" banner. Stripped from the
  // URL right after read so it doesn't linger or get bookmarked.
  const resumed = searchParams.get('resumed') === '1';
  useEffect(() => {
    if (resumed) {
      router.replace('/practice/puzzle/new');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumed]);

  const {
    board,
    tags,
    title,
    setTitle,
    description,
    setDescription,
    setForkedFromId,
    seedFen,
    seeded,
    defaultTitle,
    defaultDescription,
    fieldsChanged,
    applyDraft,
    draftFields,
  } = usePositionCreateState({
    titlePrefix: 'Puzzle',
    displayName,
    availableThemes,
    availableChunks,
    forkSeed,
    injectedFen,
    injectedChunkIds,
  });
  const [startOverOpen, setStartOverOpen] = useState(false);

  const seedMoves = forkSeed?.moves ?? injectedSolution ?? [];
  const seedNotes = forkSeed?.notes ?? injectedSolution?.map(() => '') ?? [];

  const step = usePuzzlePositionStep({
    board,
    title,
    initialMoves: seedMoves,
    initialNotes: seedNotes,
    initialFen: seedFen,
    writeDraft: (moves, notes) =>
      writeDraft({
        version: 1,
        ...draftFields(),
        moves,
        notes,
        sideToMove: board.sideToMove,
        userFlipped: board.userFlipped,
      }),
    nextPath: '/practice/puzzle/new/solution',
    draftWriteFailedMessage: t('draftWriteFailed'),
  });

  // Skipped entirely when forking/injecting — the seed owns initial state
  // and an unrelated leftover draft would silently overwrite it.
  const { hydratedFromDraft, resetHydrated } = usePositionDraftHydration<PuzzleDraftV1>({
    read: readDraft,
    enabled: !seeded,
    apply: (draft) => {
      applyDraft(draft);
      board.setSideToMove(draft.sideToMove);
      board.setUserFlipped(draft.userFlipped);
      step.seedCarried(draft.moves, draft.notes, draft.fen);
    },
  });

  // Every field is compared against the value it was seeded with, not
  // against "empty" (see `usePositionCreateState`); the solution moves and
  // notes carried to the next step are the one baseline only a puzzle has.
  const isDirty =
    !step.submitted &&
    (fieldsChanged ||
      !stringArraysEqual(step.carriedMoves, seedMoves) ||
      !stringArraysEqual(step.carriedNotes, seedNotes));

  const { isBlocking, confirm, cancel } = useUnsavedChanges({
    isDirty: disableUnsavedGuard ? false : isDirty,
  });

  function handleStartOver() {
    clearDraft();
    board.resetBoard();
    tags.reset();
    step.seedCarried(seedMoves, seedNotes, seedFen);
    setTitle(defaultTitle);
    // Restores the seeded description, not an empty string, matching what
    // `board.resetBoard()` / `tags.reset()` / `seedCarried` already do:
    // start-over discards the user's edits back to the form's baseline.
    setDescription(defaultDescription);
    // Start-over also clears the fork lineage held in component state —
    // otherwise the next write would still pin to the old parent even
    // though the user has explicitly asked for a clean slate.
    setForkedFromId(undefined);
    step.submitError.clear();
    resetHydrated();
    setStartOverOpen(false);
  }

  return (
    <>
      <div className="space-y-6">
        <PuzzleStepIndicator flow="create" current="position" />

        <FormErrorBanner ref={step.submitError.summaryRef} message={step.submitError.formMessage} />

        {hydratedFromDraft && !resumed && (
          <DraftRestoredBanner
            message={t('draftRestoredBanner')}
            discardLabel={t('draftRestoredDiscard')}
            onDiscard={() => setStartOverOpen(true)}
          />
        )}

        <PuzzlePositionFields
          board={board}
          tags={tags}
          title={title}
          onTitleChange={setTitle}
          description={description}
          onDescriptionChange={setDescription}
          pending={step.pending}
          availableThemes={availableThemes}
          availableChunks={availableChunks}
          onContinue={step.handleContinue}
          continueLabel={t('continueToSolution')}
          messageFor={step.submitError.messageFor}
        />
      </div>

      <LocalizedUnsavedChangesDialog open={isBlocking} onConfirm={confirm} onCancel={cancel} />

      <ConfirmationModal
        isOpen={startOverOpen}
        title={t('startOverConfirmTitle')}
        message={t('startOverConfirmMessage')}
        confirmText={t('startOverConfirm')}
        cancelText={t('startOverCancel')}
        confirmVariant="danger"
        onConfirm={handleStartOver}
        onCancel={() => setStartOverOpen(false)}
      />

      <PositionChangedModal
        isOpen={step.positionChangedOpen}
        onConfirm={step.confirmPositionChanged}
        onCancel={step.cancelPositionChanged}
      />
    </>
  );
}
