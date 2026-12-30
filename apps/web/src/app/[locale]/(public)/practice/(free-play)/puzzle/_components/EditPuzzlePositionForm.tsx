'use client';

import { useEffect, useState } from 'react';

import { useUnsavedChanges } from '@/_hooks/useUnsavedChanges';
import { FormErrorBanner, LocalizedUnsavedChangesDialog } from '@/app/_components';
import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { EditableBoardSkeleton } from '../../_components/EditableBoardSkeleton';
import { useFenBoardEditor } from '../../_hooks/use-fen-board-editor';
import { usePositionDraftHydration } from '../../_hooks/use-position-draft-hydration';
import { usePuzzlePositionStep } from '../_hooks/use-puzzle-position-step';
import type { PuzzleEditDraftV1 } from '../_lib/edit-draft-storage';
import { readEditDraft, writeEditDraft } from '../_lib/edit-draft-storage';
import { PositionChangedModal } from './PositionChangedModal';
import { PuzzlePositionFields } from './PuzzlePositionFields';

type Props = {
  positionId: string;
};

/**
 * The position of a published puzzle, changed by itself. Done puts it in the
 * edit draft and goes back to `EditPuzzleForm`, which saves.
 *
 * The solution is kept as long as it can be played from the new position.
 * When it cannot, the author is asked first, and Done then leads to the
 * solution instead: a puzzle without one cannot be saved.
 *
 * Opened without an edit in progress (a URL opened directly), it gives way
 * to that form, which has the puzzle to start from.
 */
export function EditPuzzlePositionForm({ positionId }: Props) {
  const router = useRouter();
  const t = useTranslations('practice.puzzle.create');
  const tEdit = useTranslations('practice.puzzle.edit');

  const editPath = `/practice/puzzle/${positionId}/edit`;
  const [draft, setDraft] = useState<PuzzleEditDraftV1 | null>(null);
  const board = useFenBoardEditor();

  const step = usePuzzlePositionStep({
    board,
    keepPlayableSolution: true,
    writeDraft: (moves, notes) =>
      draft !== null &&
      writeEditDraft(positionId, {
        ...draft,
        fen: board.trimmedFen,
        moves,
        notes,
        activeTab: board.activeTab,
        sideToMove: board.sideToMove,
        flipped: board.flipped,
      }),
    nextPath: (moves) => (moves.length === 0 ? `${editPath}/solution` : editPath),
    draftWriteFailedMessage: t('draftWriteFailed'),
  });

  const { ready } = usePositionDraftHydration<PuzzleEditDraftV1>({
    read: () => readEditDraft(positionId),
    apply: (stored) => {
      setDraft(stored);
      board.setFenInput(stored.fen);
      board.setBoardFen(stored.fen);
      board.setSideToMove(stored.sideToMove);
      board.setActiveTab(stored.activeTab);
      board.setFlipped(stored.flipped);
      step.seedCarried(stored.moves, stored.notes, stored.fen);
    },
  });

  const missing = ready && draft === null;
  useEffect(() => {
    if (missing) router.replace(editPath);
  }, [missing, router, editPath]);

  const { isBlocking, confirm, cancel } = useUnsavedChanges({
    isDirty: draft !== null && !step.submitted && board.fenInput.trim() !== draft.fen,
  });

  if (draft === null) return <EditableBoardSkeleton />;

  return (
    <>
      <div className="space-y-6">
        <FormErrorBanner ref={step.submitError.summaryRef} message={step.submitError.formMessage} />

        <PuzzlePositionFields
          board={board}
          pending={step.pending}
          onContinue={step.handleContinue}
          continueLabel={tEdit('done')}
          onCancel={() => router.push(editPath)}
          cancelLabel={t('cancel')}
          fenError={step.submitError.messageFor('fen')}
        />
      </div>

      <LocalizedUnsavedChangesDialog open={isBlocking} onConfirm={confirm} onCancel={cancel} />

      <PositionChangedModal
        isOpen={step.positionChangedOpen}
        onConfirm={step.confirmPositionChanged}
        onCancel={step.cancelPositionChanged}
      />
    </>
  );
}
