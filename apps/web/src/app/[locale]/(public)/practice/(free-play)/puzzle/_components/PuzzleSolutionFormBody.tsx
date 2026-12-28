'use client';

import type { ReactNode } from 'react';

import { FormErrorBanner, LocalizedUnsavedChangesDialog } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { FormMode } from '@/lib/form-mode';

import type { PuzzleSolutionStepApi } from '../_hooks/use-puzzle-solution-step';
import { PuzzleSolutionFields } from './PuzzleSolutionFields';
import { PuzzleSolutionSkeleton } from './PuzzleSolutionSkeleton';
import { PuzzleStepIndicator } from './PuzzleStepIndicator';

type Props = {
  /** Which wizard the step indicator should draw. */
  flow: FormMode;
  step: PuzzleSolutionStepApi;
  onContinue: () => void;
  /** Names the step Continue leads to, which differs per flow. */
  continueLabel: string;
  /**
   * Shown under the step's buttons: the create flow's server-draft controls
   * (save bar, conflict dialog, why Continue stopped). The edit flow has no
   * server draft and passes nothing.
   */
  draftBar?: ReactNode;
};

/**
 * The rendering half of the puzzle solution step, shared by the create and
 * edit wizards.
 *
 * @description
 * `usePuzzleSolutionStep` already unified the behaviour of the two forms;
 * this is the markup that was still copied between them — the step indicator,
 * the pre-hydration skeleton, the error banner, the fields, and the
 * unsaved-changes dialog. What genuinely differs (which sessionStorage slot
 * the draft lives in, where Back and Continue lead) is decided by the two
 * callers and reaches the hook, not this component; all that is left to
 * pass here is which flow the indicator is drawing and where Continue leads.
 *
 * Rendering the skeleton before `step.ready` is not cosmetic: the draft lives
 * in sessionStorage, which is empty during SSR, so hydrating the real fields
 * from a lazy initializer would mismatch. Same rationale as
 * `CreateDetailsForm`.
 */
export function PuzzleSolutionFormBody({ flow, step, onContinue, continueLabel, draftBar }: Props) {
  const t = useTranslations('practice.puzzle.create');

  const stepIndicator = <PuzzleStepIndicator flow={flow} current="solution" />;

  if (!step.ready) {
    return (
      <div className="space-y-6">
        {stepIndicator}
        <PuzzleSolutionSkeleton />
      </div>
    );
  }

  return (
    <>
      <div className="space-y-6">
        {stepIndicator}

        <FormErrorBanner message={step.error} />

        <PuzzleSolutionFields
          baseFen={step.draft?.fen ?? ''}
          flipped={step.flipped}
          onFlip={step.toggleFlip}
          solution={step.solution}
          pending={step.pending}
          onBack={step.handleBack}
          backLabel={t('backToPosition')}
          onPrimaryAction={onContinue}
          primaryActionLabel={continueLabel}
          primaryActionDisabled={step.solution.moves.length === 0}
        />

        {draftBar}
      </div>

      <LocalizedUnsavedChangesDialog
        open={step.isBlocking}
        onConfirm={step.confirmLeave}
        onCancel={step.cancelLeave}
      />
    </>
  );
}
