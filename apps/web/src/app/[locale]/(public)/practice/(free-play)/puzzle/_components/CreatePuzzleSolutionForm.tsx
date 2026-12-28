'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useUnsavedChanges } from '@/_hooks/useUnsavedChanges';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import {
  type PositionDraftPayload,
  positionDraftPayloadKey,
} from '@blindfold-chess/features/position-draft';

import {
  ContinueBlockedNotice,
  PositionDraftConflictDialog,
  PositionDraftSaveBar,
} from '../../_components/position-draft';
import { useLaterStepDraftLink, useLaterStepDraftSync } from '../../_hooks/use-later-step-draft';
import type { PositionDraftSync } from '../../_hooks/use-position-draft-sync';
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
const DETAILS_PATH = '/practice/puzzle/new/details';
/** Where the member's saved drafts are listed. */
const DRAFTS_LIST_HREF = '/mypage/drafts';

/** Everything but the solution, which is all this step edits. */
function exceptSolutionKey(payload: PositionDraftPayload): string {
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
  const t = useTranslations('practice.puzzle.create');
  const draftsEnabled = !disableUnsavedGuard;

  const stepLink = useLaterStepDraftLink<PuzzleDraftV1>({
    readSlot: readDraft,
    firstStepPath: FIRST_STEP_PATH,
    stepPath: SOLUTION_PATH,
  });
  const [continueBlockedBySave, setContinueBlockedBySave] = useState(false);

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
      // offline. Continue is different: the details step takes the slot for
      // the server's copy and publishes the latter.
      return true;
    }
    if (!saved) setContinueBlockedBySave(true);
    return saved;
  }, []);

  const step = usePuzzleSolutionStep<PuzzleDraftV1>({
    read: stepLink.readOwnSlot,
    missingDraftPath: stepLink.firstStepOfUrlDraft,
    write: (draft, moves, notes) => writeDraft(stepLink.withLink({ ...draft, moves, notes })),
    // `?resumed=1` tells the position step this is an in-session Back, so
    // it hydrates silently without the "continuing from a draft" banner.
    backPath: stepLink.link
      ? `${stepLink.withDraftParam(FIRST_STEP_PATH)}&resumed=1`
      : `${FIRST_STEP_PATH}?resumed=1`,
    // This form runs the guard itself (below): attached to a draft, "unsaved"
    // is the sync's verdict, which only exists after this hook has run.
    disableUnsavedGuard: true,
    draftWriteFailedMessage: t('draftWriteFailed'),
    beforeNavigate: stepLink.link ? flushBeforeLeaving : undefined,
  });

  const { sync } = useLaterStepDraftSync<PuzzleDraftV1>(stepLink, {
    kind: 'puzzle',
    draftsEnabled,
    firstStepPath: FIRST_STEP_PATH,
    slot: step.draft,
    readSlot: readDraft,
    writeSlot: writeDraft,
    slotToPayload: puzzleSlotToPayload,
    withEdits: (slot) => ({ ...slot, moves: step.solution.moves, notes: step.solution.notes }),
    adoptDeviceCopy: (device, fromSlot) => {
      if (exceptSolutionKey(device) !== exceptSolutionKey(fromSlot)) return false;
      const solution = payloadToSlotFields(device);
      step.solution.setMoves(solution.moves);
      step.solution.setNotes(solution.notes);
      return true;
    },
  });
  useEffect(() => {
    syncRef.current = sync;
  });

  // Attached to a draft, "unsaved" means "not yet on the server" — the
  // baseline moves with every successful save. Unattached, it means the
  // solution changed since the step opened, as before drafts existed.
  const contentDirty = sync.link !== null ? sync.isDirty : step.solutionChanged;
  const isDirty = !step.submitted && !stepLink.replacingUrl && contentDirty;
  const guard = useUnsavedChanges({ isDirty: disableUnsavedGuard ? false : isDirty });

  function handleContinue() {
    setContinueBlockedBySave(false);
    if (!validatePuzzleSolution(step.solution, t('solutionRequired'))) return;
    step.persistAndNavigate(stepLink.withDraftParam(DETAILS_PATH));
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
      onContinue={handleContinue}
      continueLabel={t('continueToDetails')}
      draftBar={
        draftsEnabled && (
          <>
            <ContinueBlockedNotice blocked={continueBlockedBySave} sync={sync} />
            <PositionDraftSaveBar sync={sync} canSave listHref={DRAFTS_LIST_HREF} />
            <PositionDraftConflictDialog conflict={sync.conflict} />
          </>
        )
      }
    />
  );
}
