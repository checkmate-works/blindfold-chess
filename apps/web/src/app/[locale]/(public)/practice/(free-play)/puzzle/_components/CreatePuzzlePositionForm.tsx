'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useSearchParams } from 'next/navigation';

import { useUnsavedChanges } from '@/_hooks/useUnsavedChanges';
import { FormErrorBanner, LocalizedUnsavedChangesDialog } from '@/app/_components';
import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';
import { useLatestRef } from '@blindfold-chess/features/common/client';
import {
  type PositionDraftPayload,
  readPendingPositionDraft,
  resolveInitialPositionDraft,
} from '@blindfold-chess/features/position-draft';
import { flushSync } from 'react-dom';

import type { ChunkOption } from '@/lib/chunks/types';
import { localStorageAdapter } from '@/lib/persistent-settings/local-storage-adapter';
import type { PositionDraftSeed } from '@/lib/position-drafts/load-for-page';
import type { PositionKind } from '@/lib/positions/kind';
import type { ThemeOption } from '@/lib/themes/types';

import { ConfirmationModal } from '@/app/[locale]/_components/ConfirmationModal';
import { DraftRestoredBanner } from '@/app/[locale]/_components/DraftRestoredBanner';

import {
  PendingDraftBanner,
  PositionDraftConflictDialog,
  PositionDraftNotices,
  PositionDraftSaveBar,
} from '../../_components/position-draft';
import { usePositionCreateState } from '../../_hooks/use-position-create-state';
import { usePositionDraftHydration } from '../../_hooks/use-position-draft-hydration';
import {
  type PositionDraftLink,
  type PositionDraftSync,
  usePositionDraftSync,
} from '../../_hooks/use-position-draft-sync';
import { payloadToSlotFields, puzzleSlotToPayload } from '../../_lib/position-draft-payload';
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
  /**
   * The member's saved draft when the page was opened with `?draft=<id>`.
   * It owns the initial state (the page passes no other seed with it),
   * solution included, and attaches the form to that draft, so edits are
   * saved back to it.
   */
  draftSeed?: PositionDraftSeed;
};

/** The flow's first step, without locale or `?draft=`. */
const FIRST_STEP_PATH = '/practice/puzzle/new';
const SOLUTION_PATH = '/practice/puzzle/new/solution';
/** Where the member's saved drafts are listed. */
const DRAFTS_LIST_HREF = '/mypage/drafts';

function withDraftParam(path: string, draftId: string): string {
  return `${path}?draft=${encodeURIComponent(draftId)}`;
}

/**
 * The hand-off slot this page may restore when it was opened without
 * `?draft=`. A slot that names a draft belongs to that draft's page only:
 * restoring it here would put draft A's leftovers (or those of a draft
 * already published) into a new, unattached form, and its next save would
 * create a copy. The slot keeps its shape — the draft link is two optional
 * fields — because the editing flows read slots through the same hooks.
 */
function readUnattachedSlot(): PuzzleDraftV1 | null {
  const slot = readDraft();
  return slot !== null && slot.draftId === undefined ? slot : null;
}

/**
 * Puzzle creation, step one: board, side to move, title, description and
 * tags, with the solution carried through to the next step.
 *
 * A signed-in author can keep the work as a server draft ("Save draft"
 * creates it; after that it autosaves and saves again before moving on),
 * and reopen it with `?draft=<id>` on this or another device. Without a
 * draft the form behaves as it always has: the hand-off slot alone carries
 * it to the next step.
 */
export function CreatePuzzlePositionForm({
  displayName,
  disableUnsavedGuard = false,
  availableThemes = [],
  availableChunks = [],
  forkSeed,
  injectedFen,
  injectedSolution,
  injectedChunkIds,
  draftSeed,
}: Props = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations('practice.puzzle.create');
  const tDrafts = useTranslations('practice.positionDrafts');

  // The draft the page opened with. Read once: after the first save the page
  // re-renders with `?draft=` and a seed of its own, which must not reset
  // the editor or re-run the opening below.
  const openedSeed = useRef(draftSeed).current;
  const draftsEnabled = !disableUnsavedGuard;

  // Set by the solution step's Back button (`?resumed=1`) to distinguish
  // "the user just navigated back within this authoring session" from a
  // genuine cold `/new` hit with a leftover draft — only the latter should
  // show the "Continuing from a previous draft" banner. Stripped from the
  // URL right after read so it doesn't linger or get bookmarked; `?draft=`
  // stays, since it names the draft this page is editing.
  const resumed = searchParams.get('resumed') === '1';
  useEffect(() => {
    if (resumed) {
      const draftParam = searchParams.get('draft');
      router.replace(
        draftParam === null ? FIRST_STEP_PATH : withDraftParam(FIRST_STEP_PATH, draftParam)
      );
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
    applyPayload,
    contentPayload,
    draftFields,
  } = usePositionCreateState({
    titlePrefix: 'Puzzle',
    displayName,
    availableThemes,
    availableChunks,
    forkSeed,
    injectedFen,
    injectedChunkIds,
    draftSeed: openedSeed,
  });
  const [startOverOpen, setStartOverOpen] = useState(false);
  // The last "Continue" stopped because the draft could not be saved.
  const [continueBlockedBySave, setContinueBlockedBySave] = useState(false);
  // Set only around this form's own URL replacements, so the unsaved-changes
  // guard does not ask the author about a navigation they did not make.
  const [replacingUrl, setReplacingUrl] = useState(false);

  // The link handed to the sync hook: the opened draft once its initial
  // content is settled, then whatever the hook reports back.
  const [link, setLink] = useState<PositionDraftLink | null>(null);
  const [saveOnMount, setSaveOnMount] = useState(false);
  // The same link, readable right after an `await` (state is a render behind).
  const latestLinkRef = useRef<PositionDraftLink | null>(null);
  // The draft id the URL currently names.
  const urlDraftIdRef = useRef<string | null>(openedSeed?.id ?? null);

  const seedSolution = useRef(openedSeed ? payloadToSlotFields(openedSeed.payload) : null).current;
  const seedMoves = seedSolution?.moves ?? forkSeed?.moves ?? injectedSolution ?? [];
  const seedNotes = seedSolution?.notes ?? forkSeed?.notes ?? injectedSolution?.map(() => '') ?? [];

  // The sync hook is created below the step (its payload includes the
  // step's carried solution), so the step reaches it through a ref.
  const syncRef = useRef<PositionDraftSync | null>(null);
  const flushBeforeContinue = useCallback(async () => {
    const saved = (await syncRef.current?.flush()) ?? true;
    // Stop here when the server did not take the content: the preview
    // publishes the server's copy, so going on would publish the previous
    // revision, and successfully, so the author would never learn the last
    // edits were left out. The content stays on this device and the save
    // bar says what went wrong (a conflict opens its own dialog).
    if (!saved) setContinueBlockedBySave(true);
    return saved;
  }, []);

  /** The slot this step would hand over now, without a draft link. */
  const currentSlot = (moves: string[], notes: string[]): PuzzleDraftV1 => ({
    version: 1,
    ...draftFields(),
    moves,
    notes,
    sideToMove: board.sideToMove,
    userFlipped: board.userFlipped,
  });

  const step = usePuzzlePositionStep({
    board,
    title,
    initialMoves: seedMoves,
    initialNotes: seedNotes,
    initialFen: seedFen,
    writeDraft: (moves, notes) => {
      const attached = latestLinkRef.current;
      return writeDraft({
        ...currentSlot(moves, notes),
        ...(attached ? { draftId: attached.draftId, draftRevision: attached.revision } : {}),
      });
    },
    nextPath: link ? withDraftParam(SOLUTION_PATH, link.draftId) : SOLUTION_PATH,
    draftWriteFailedMessage: t('draftWriteFailed'),
    // Unattached, there is no server copy to fall behind and Continue moves
    // on synchronously, as it did before drafts existed.
    beforeNavigate: link ? flushBeforeContinue : undefined,
  });

  // Skipped entirely when a draft, a fork or an injection seeds the form —
  // the seed owns initial state and an unrelated leftover slot would
  // silently overwrite it (an opened draft reads its own slot below). Only a
  // slot that names no draft is restored here (see `readUnattachedSlot`).
  const { hydratedFromDraft, resetHydrated } = usePositionDraftHydration<PuzzleDraftV1>({
    read: readUnattachedSlot,
    enabled: !seeded,
    apply: (draft) => {
      applyDraft(draft);
      board.setSideToMove(draft.sideToMove);
      board.setUserFlipped(draft.userFlipped);
      step.seedCarried(draft.moves, draft.notes, draft.fen);
    },
  });

  // Opening a saved draft: the device may hold a newer copy of it than the
  // server — the hand-off slot of a "Back" return, or content whose save
  // failed (the pending entry, preferred when both exist, since it is
  // written on every failed save and cleared by every successful one). The
  // slot counts only when it names this draft, for the same reason as
  // above. `resolveInitialPositionDraft` decides which content to show; it
  // is applied, solution included, before the link is handed to the sync
  // hook, because the hook takes the editor's content at that moment as
  // what the server has.
  useEffect(() => {
    if (!openedSeed || !draftsEnabled) return;
    let cancelled = false;
    const slot = readDraft();
    const ownSlot = slot !== null && slot.draftId === openedSeed.id ? slot : null;
    void readPendingPositionDraft(localStorageAdapter, 'puzzle', openedSeed.id)
      .catch(() => null)
      .then((pendingEntry) => {
        if (cancelled) return;
        const local = pendingEntry
          ? { baseRevision: pendingEntry.baseRevision, payload: pendingEntry.payload }
          : ownSlot
            ? { baseRevision: ownSlot.draftRevision ?? null, payload: puzzleSlotToPayload(ownSlot) }
            : null;
        const resolved = resolveInitialPositionDraft(
          { revision: openedSeed.revision, payload: openedSeed.payload },
          local
        );
        if (resolved.payload !== openedSeed.payload) applyPayload(resolved.payload);
        const solution = payloadToSlotFields(resolved.payload);
        step.seedCarried(solution.moves, solution.notes, resolved.payload.fen.trim());
        if (ownSlot) {
          board.setActiveTab(ownSlot.activeTab);
          board.setFlipped(ownSlot.flipped);
          board.setUserFlipped(ownSlot.userFlipped);
        } else if (resolved.payload !== openedSeed.payload) {
          board.setFlipped(isBlackToMoveFromFen(resolved.payload.fen));
        }
        const opened = { draftId: openedSeed.id, revision: resolved.revision };
        latestLinkRef.current = opened;
        setLink(opened);
        setSaveOnMount(resolved.saveOnMount);
      });
    return () => {
      cancelled = true;
    };
    // Once per mount: the opened seed is fixed and the setters are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentSlotRef = useLatestRef(() => currentSlot(step.carriedMoves, step.carriedNotes));

  /** Replace the URL without the unsaved-changes guard taking it for leaving. */
  const replaceUrl = useCallback(
    (path: string) => {
      flushSync(() => setReplacingUrl(true));
      router.replace(path);
      setReplacingUrl(false);
    },
    [router]
  );

  const handleLinkChange = useCallback(
    (next: PositionDraftLink) => {
      latestLinkRef.current = next;
      setLink(next);
      // Keep the slot pointing at the draft, so a reload of any step finds
      // it. A slot of another draft is left alone; an unattached one is this
      // form's own only when the form did not open a draft. The content on
      // screen goes in with the new revision: the solution step and a reload
      // here take the slot for the server's copy at that revision, so the
      // older content a "Back" left in it would otherwise be saved back over
      // the newer revision without a conflict.
      const slot = readDraft();
      if (
        slot !== null &&
        (slot.draftId === next.draftId || (slot.draftId === undefined && !openedSeed))
      ) {
        writeDraft({
          ...slot,
          ...currentSlotRef.current(),
          draftId: next.draftId,
          draftRevision: next.revision,
        });
      }
      if (urlDraftIdRef.current !== next.draftId) {
        urlDraftIdRef.current = next.draftId;
        replaceUrl(withDraftParam(FIRST_STEP_PATH, next.draftId));
      }
    },
    [openedSeed, replaceUrl, currentSlotRef]
  );

  const sync = usePositionDraftSync({
    kind: 'puzzle',
    // A guest has no drafts. An opened draft waits until its initial content
    // is settled, so the hook never sees it as a new, unattached form.
    enabled: draftsEnabled && (!openedSeed || link !== null),
    link,
    // The draft holds content only: the solution as one list of move + note
    // pairs (the step's two parallel arrays can drift apart in length), and
    // no view state — orientation and tab belong to this device, and the
    // side to move is read back from the FEN.
    payload: contentPayload(
      step.carriedMoves.map((san, i) => ({ san, note: step.carriedNotes[i] ?? '' }))
    ),
    saveOnMount,
    firstStepPath: FIRST_STEP_PATH,
    onLinkChange: handleLinkChange,
  });
  useEffect(() => {
    syncRef.current = sync;
  });

  // Deleting the draft leaves the URL naming a row that no longer exists;
  // a reload would be a 404. The editor content stays, unattached.
  const saveBarSync = useMemo<PositionDraftSync>(
    () => ({
      ...sync,
      remove: async () => {
        const removed = await sync.remove();
        if (removed) {
          latestLinkRef.current = null;
          urlDraftIdRef.current = null;
          setLink(null);
          replaceUrl(FIRST_STEP_PATH);
        }
        return removed;
      },
    }),
    [sync, replaceUrl]
  );

  const restorePendingNew = (payload: PositionDraftPayload) => {
    applyPayload(payload);
    const solution = payloadToSlotFields(payload);
    step.seedCarried(solution.moves, solution.notes, payload.fen.trim());
  };

  // A draft whose fork source was deleted or stopped allowing forks cannot be
  // published, and the form deliberately offers no way to drop the fork and
  // publish the content as an original: that would let a copy of someone
  // else's puzzle go out as the author's own. The server refuses it too
  // (`fork_source_*`); stopping here says why before the next steps.
  const forkSourceUnavailable = openedSeed?.references.forkSource === 'unavailable';

  // Attached to a draft, "unsaved" means "not yet on the server" — the
  // baseline moves with every successful save. Unattached, it means
  // "changed from what the form was seeded with", as before drafts existed:
  // every field against its seed, plus the solution moves and notes carried
  // to the next step, the one baseline only a puzzle has.
  const contentDirty =
    sync.link !== null
      ? sync.isDirty
      : fieldsChanged ||
        !stringArraysEqual(step.carriedMoves, seedMoves) ||
        !stringArraysEqual(step.carriedNotes, seedNotes);
  const isDirty = !step.submitted && !replacingUrl && contentDirty;

  const { isBlocking, confirm, cancel } = useUnsavedChanges({
    isDirty: disableUnsavedGuard ? false : isDirty,
  });

  function handleContinue() {
    setContinueBlockedBySave(false);
    if (forkSourceUnavailable) return;
    step.handleContinue();
  }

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

        {draftsEnabled && (
          <>
            <PendingDraftBanner pendingNew={sync.pendingNew} onRestore={restorePendingNew} />
            <PositionDraftNotices references={openedSeed?.references ?? null} />
          </>
        )}

        <FormErrorBanner ref={step.submitError.summaryRef} message={step.submitError.formMessage} />

        {/*
         * Only for a slot restored into an unattached form. Once the work is
         * a saved draft, "start over" would leave the draft behind with the
         * old content; the save bar's "Delete draft" is the way to drop it.
         */}
        {hydratedFromDraft && !resumed && sync.link === null && (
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
          onContinue={handleContinue}
          continueLabel={t('continueToSolution')}
          messageFor={step.submitError.messageFor}
          draftBar={
            draftsEnabled && (
              <PositionDraftSaveBar sync={saveBarSync} canSave listHref={DRAFTS_LIST_HREF} />
            )
          }
          continueDisabled={forkSourceUnavailable}
          continueDescribedBy={forkSourceUnavailable ? 'fork-source-unavailable' : undefined}
          afterContinue={
            <>
              {forkSourceUnavailable && (
                <p id="fork-source-unavailable" className="text-sm text-destructive">
                  {tDrafts('forkSourceUnavailable')}
                </p>
              )}
              {/*
               * Said next to the button that seemed to do nothing. Not while
               * the conflict dialog is open (it explains itself and holds
               * focus) and gone once a later save succeeds, when Continue
               * will work.
               */}
              {continueBlockedBySave && sync.conflict === null && sync.status !== 'saved' && (
                <p role="alert" className="text-sm text-destructive">
                  {tDrafts('statusError')}
                </p>
              )}
            </>
          }
        />
      </div>

      <PositionDraftConflictDialog conflict={sync.conflict} />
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
