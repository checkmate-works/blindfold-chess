'use client';

import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { usePuzzleSolutionStep } from '../_hooks/use-puzzle-solution-step';
import type { PuzzleEditDraftV1 } from '../_lib/edit-draft-storage';
import { readEditDraft, writeEditDraft } from '../_lib/edit-draft-storage';
import { validatePuzzleSolution } from '../_lib/validate-puzzle-form';
import { PuzzleSolutionFormBody } from './PuzzleSolutionFormBody';

type Props = {
  positionId: string;
};

/**
 * The solution of a published puzzle and its notes, changed by themselves.
 * Done puts them in the edit draft and goes back to `EditPuzzleForm`, which
 * saves; so does Cancel, without them. Opened without an edit in progress
 * (a URL opened directly), it gives way to that form, which has the puzzle to
 * start from.
 */
export function EditPuzzleSolutionForm({ positionId }: Props) {
  const router = useRouter();
  const t = useTranslations('practice.puzzle.create');
  const tEdit = useTranslations('practice.puzzle.edit');
  const editPath = `/practice/puzzle/${positionId}/edit`;

  const step = usePuzzleSolutionStep<PuzzleEditDraftV1>({
    read: () => readEditDraft(positionId),
    missingDraftPath: editPath,
    write: (draft, moves, notes) => writeEditDraft(positionId, { ...draft, moves, notes }),
    draftWriteFailedMessage: t('draftWriteFailed'),
  });

  function handleDone() {
    if (!validatePuzzleSolution(step.solution, t('solutionRequired'))) return;
    step.persistAndNavigate(editPath);
  }

  return (
    <PuzzleSolutionFormBody
      step={step}
      onContinue={handleDone}
      continueLabel={tEdit('done')}
      onBack={() => router.push(editPath)}
      backLabel={t('cancel')}
    />
  );
}
