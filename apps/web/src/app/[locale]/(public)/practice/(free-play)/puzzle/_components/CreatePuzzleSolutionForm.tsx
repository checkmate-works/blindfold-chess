'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useUnsavedChanges } from '@/_hooks/useUnsavedChanges';
import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { useLatestRef } from '@blindfold-chess/features/common/client';
import {
  type PositionDraftPayload,
  positionDraftPayloadKey,
  readPendingPositionDraft,
  resolveInitialPositionDraft,
} from '@blindfold-chess/features/position-draft';
import { flushSync } from 'react-dom';

import { localStorageAdapter } from '@/lib/persistent-settings/local-storage-adapter';

import {
  PositionDraftConflictDialog,
  PositionDraftSaveBar,
} from '../../_components/position-draft';
import {
  type PositionDraftLink,
  type PositionDraftSync,
  usePositionDraftSync,
} from '../../_hooks/use-position-draft-sync';
import { payloadToSlotFields, puzzleSlotToPayload } from '../../_lib/position-draft-payload';
import { usePuzzleSolutionStep } from '../_hooks/use-puzzle-solution-step';
import { readDraft, writeDraft } from '../_lib/draft-storage';
import type { PuzzleDraftV1 } from '../_lib/draft-storage';
import { validatePuzzleSolution } from '../_lib/validate-puzzle-form';
import { PuzzleSolutionFormBody } from './PuzzleSolutionFormBody';

type Props = {
  /** Mirrors CreatePuzzlePositionForm's — disabled behind the guest gate. */
  disableUnsavedGuard?: boolean;
};

/** The flow's first step, without locale or `?draft=`. */
const FIRST_STEP_PATH = '/practice/puzzle/new';
const SOLUTION_PATH = '/practice/puzzle/new/solution';
const PREVIEW_PATH = '/practice/puzzle/new/preview';
/** Where the member's saved drafts are listed. */
const DRAFTS_LIST_HREF = '/mypage/drafts';

/** Stands in for the content until the slot is read; the sync is off meanwhile. */
const NO_CONTENT: PositionDraftPayload = {
  version: 1,
  fen: '',
  title: '',
  description: '',
  themeIds: [],
  chunkIds: [],
  forkedFromId: null,
  solution: [],
};

function withDraftParam(path: string, draftId: string | null): string {
  return draftId === null ? path : `${path}?draft=${encodeURIComponent(draftId)}`;
}

/** The slot with this step's draft link, or with none (dropping a stale one). */
function withLink(slot: PuzzleDraftV1, link: PositionDraftLink | null): PuzzleDraftV1 {
  const { draftId: _draftId, draftRevision: _draftRevision, ...rest } = slot;
  return link ? { ...rest, draftId: link.draftId, draftRevision: link.revision } : rest;
}

/**
 * The slot as a draft payload, with the solution being edited on this step.
 * The draft keeps content only: the solution becomes one list of move + note
 * pairs (the slot's two parallel arrays can drift apart in length), and the
 * slot's view state (tab, orientation, side-to-move toggle) is left out,
 * because it belongs to this device and the side to move is in the FEN.
 */
function stepPayload(slot: PuzzleDraftV1, moves: string[], notes: string[]): PositionDraftPayload {
  return puzzleSlotToPayload({ ...slot, moves, notes });
}

/** Everything but the solution, for telling whether two copies share a position step. */
function positionStepKey(payload: PositionDraftPayload): string {
  return positionDraftPayloadKey({ ...payload, solution: [] });
}

/**
 * Puzzle creation, step two: the solution moves and their notes.
 *
 * When the work is a saved draft (the slot and the URL's `?draft=` name it),
 * the solution autosaves to it and is saved again before moving to another
 * step; "Save draft" here also creates one for an unattached form.
 */
export function CreatePuzzleSolutionForm({ disableUnsavedGuard = false }: Props = {}) {
  const router = useRouter();
  const t = useTranslations('practice.puzzle.create');
  const tDrafts = useTranslations('practice.positionDrafts');
  const draftsEnabled = !disableUnsavedGuard;

  // The draft id the URL names, read with the slot after mount.
  const urlDraftIdRef = useRef<string | null>(null);
  const [link, setLink] = useState<PositionDraftLink | null>(null);
  // The same link, readable right after an `await` (state is a render behind).
  const latestLinkRef = useRef<PositionDraftLink | null>(null);
  const [saveOnMount, setSaveOnMount] = useState(false);
  // Whether the link of an attached slot is settled (see the opening below).
  const [linkSettled, setLinkSettled] = useState(false);
  const [continueBlockedBySave, setContinueBlockedBySave] = useState(false);
  // Set only around this form's own URL replacements, so the unsaved-changes
  // guard does not ask the author about a navigation they did not make.
  const [replacingUrl, setReplacingUrl] = useState(false);

  /**
   * The slot, when it belongs to the page's `?draft=`. The slot keeps the
   * shape the edit flow's shared hooks read, with the draft link as two
   * optional fields, so whose it is gets decided here: a slot naming draft A
   * opened under `?draft=B` (or under no `?draft=`) would put A's content
   * into B and overwrite it on the next save, and one with no draft opened
   * under `?draft=` would detach the page from its draft. Either way the
   * author is sent back to the first step, which opens the URL's draft (or
   * a fresh form) from the server. A slot naming a draft must also say which
   * revision it was saved at, or its first save could not be checked for
   * conflicts.
   */
  const readOwnSlot = (): PuzzleDraftV1 | null => {
    const urlDraftId = new URLSearchParams(window.location.search).get('draft');
    urlDraftIdRef.current = urlDraftId;
    const slot = readDraft();
    if (slot === null || (slot.draftId ?? null) !== urlDraftId) return null;
    if (slot.draftId !== undefined && slot.draftRevision === undefined) return null;
    return slot;
  };

  // The sync hook needs the step's solution, so the step reaches it later
  // through a ref.
  const syncRef = useRef<PositionDraftSync | null>(null);
  const flushBeforeLeaving = useCallback(async (move: 'back' | 'continue') => {
    const saved = (await syncRef.current?.flush()) ?? true;
    if (move === 'back') {
      // Back goes on even when the save did not get through: the slot is
      // written with what is on screen, the content is also kept on this
      // device, and the first step opens the draft preferring that copy and
      // saves it again. Holding the author here would only trap them while
      // offline. Continue is different: the preview publishes the server's
      // copy.
      return true;
    }
    if (!saved) setContinueBlockedBySave(true);
    return saved;
  }, []);

  const step = usePuzzleSolutionStep<PuzzleDraftV1>({
    read: readOwnSlot,
    missingDraftPath: () => withDraftParam(FIRST_STEP_PATH, urlDraftIdRef.current),
    write: (draft, moves, notes) =>
      writeDraft(withLink({ ...draft, moves, notes }, latestLinkRef.current)),
    // `?resumed=1` tells the position step this is an in-session Back, so
    // it hydrates silently without the "continuing from a draft" banner.
    backPath: link
      ? `${withDraftParam(FIRST_STEP_PATH, link.draftId)}&resumed=1`
      : `${FIRST_STEP_PATH}?resumed=1`,
    // This form runs the guard itself (below): attached to a draft, "unsaved"
    // is the sync's verdict, which only exists after this hook has run.
    disableUnsavedGuard: true,
    draftWriteFailedMessage: t('draftWriteFailed'),
    beforeNavigate: link ? flushBeforeLeaving : undefined,
  });

  // Settling the step's draft link once the slot is read. A copy kept on
  // this device after a failed save is newer than the slot; when it only
  // differs in the solution it is shown here and saved straight away, and
  // when the position step differs too it belongs on the first step, which
  // opens the draft preferring that copy.
  const slot = step.draft;
  const latestSolutionRef = useLatestRef({
    moves: step.solution.moves,
    notes: step.solution.notes,
  });
  const openStarted = useRef(false);
  useEffect(() => {
    if (!step.ready || slot === null || openStarted.current) return;
    openStarted.current = true;
    if (!draftsEnabled || slot.draftId === undefined || slot.draftRevision === undefined) return;
    const draftId = slot.draftId;
    const slotLink = { draftId, revision: slot.draftRevision };
    const slotPayload = puzzleSlotToPayload(slot);
    void readPendingPositionDraft(localStorageAdapter, 'puzzle', draftId)
      .catch(() => null)
      .then((pendingEntry) => {
        const resolved = resolveInitialPositionDraft(
          { revision: slotLink.revision, payload: slotPayload },
          pendingEntry
            ? { baseRevision: pendingEntry.baseRevision, payload: pendingEntry.payload }
            : null
        );
        if (resolved.payload !== slotPayload) {
          if (positionStepKey(resolved.payload) !== positionStepKey(slotPayload)) {
            router.replace(withDraftParam(FIRST_STEP_PATH, draftId));
            return;
          }
          const solution = payloadToSlotFields(resolved.payload);
          step.solution.setMoves(solution.moves);
          step.solution.setNotes(solution.notes);
        }
        const openedLink = { draftId, revision: resolved.revision };
        latestLinkRef.current = openedLink;
        setLink(openedLink);
        setSaveOnMount(resolved.saveOnMount);
        setLinkSettled(true);
      });
    // Once, when the slot has been read; the setters are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.ready]);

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
      // it. The slot is this step's own when it names this draft, or names
      // none because "Save draft" here has just created the draft; a slot
      // deleted with its draft stays gone until the next move writes it.
      // The solution on screen goes in with the new revision: a reload
      // takes the slot for the server's copy at that revision, so an older
      // solution left beside a newer revision would be saved back over the
      // newer one.
      const current = readDraft();
      if (current !== null && (current.draftId === next.draftId || current.draftId === undefined)) {
        const { moves, notes } = latestSolutionRef.current;
        writeDraft(withLink({ ...current, moves, notes }, next));
      }
      if (urlDraftIdRef.current !== next.draftId) {
        urlDraftIdRef.current = next.draftId;
        replaceUrl(withDraftParam(SOLUTION_PATH, next.draftId));
      }
    },
    [replaceUrl, latestSolutionRef]
  );

  // The step's content and link are settled, so the sync may start: an
  // unattached slot as soon as it is read, an attached one once the opening
  // above has decided its content and revision.
  const opened = slot !== null && (slot.draftId === undefined || linkSettled);

  const sync = usePositionDraftSync({
    kind: 'puzzle',
    // A guest has no drafts; nothing is synced until the slot is read and
    // the link settled, so the hook never takes a half-open step for the
    // server's copy.
    enabled: draftsEnabled && opened,
    link,
    payload: slot ? stepPayload(slot, step.solution.moves, step.solution.notes) : NO_CONTENT,
    saveOnMount,
    firstStepPath: FIRST_STEP_PATH,
    onLinkChange: handleLinkChange,
  });
  useEffect(() => {
    syncRef.current = sync;
  });

  // Deleting the draft leaves the URL naming a row that no longer exists;
  // a reload would be a 404. The step's content stays, unattached (the
  // hook also cleared the slot; the next move writes it again).
  const saveBarSync = useMemo<PositionDraftSync>(
    () => ({
      ...sync,
      remove: async () => {
        const removed = await sync.remove();
        if (removed) {
          latestLinkRef.current = null;
          urlDraftIdRef.current = null;
          setLink(null);
          replaceUrl(SOLUTION_PATH);
        }
        return removed;
      },
    }),
    [sync, replaceUrl]
  );

  // Attached to a draft, "unsaved" means "not yet on the server" — the
  // baseline moves with every successful save. Unattached, it means the
  // solution changed since the step opened, as before drafts existed.
  const contentDirty = sync.link !== null ? sync.isDirty : step.solutionChanged;
  const isDirty = !step.submitted && !replacingUrl && contentDirty;
  const guard = useUnsavedChanges({ isDirty: disableUnsavedGuard ? false : isDirty });

  function handleContinueToPreview() {
    setContinueBlockedBySave(false);
    if (!validatePuzzleSolution(step.solution, t('solutionRequired'))) return;
    step.persistAndNavigate(withDraftParam(PREVIEW_PATH, latestLinkRef.current?.draftId ?? null));
  }

  return (
    <PuzzleSolutionFormBody
      flow="create"
      step={{
        ...step,
        isBlocking: guard.isBlocking,
        confirmLeave: guard.confirm,
        cancelLeave: guard.cancel,
      }}
      onContinueToPreview={handleContinueToPreview}
      draftBar={
        draftsEnabled && (
          <>
            {/*
             * Said next to the buttons that seemed to do nothing. Not while
             * the conflict dialog is open (it explains itself and holds
             * focus) and gone once a later save succeeds, when Continue
             * will work.
             */}
            {continueBlockedBySave && sync.conflict === null && sync.status !== 'saved' && (
              <p role="alert" className="text-sm text-destructive">
                {tDrafts('statusError')}
              </p>
            )}
            <PositionDraftSaveBar sync={saveBarSync} canSave listHref={DRAFTS_LIST_HREF} />
            <PositionDraftConflictDialog conflict={sync.conflict} />
          </>
        )
      }
    />
  );
}
