'use client';

import type { ReactNode } from 'react';

import { FormErrorBanner, LocalizedUnsavedChangesDialog } from '@/app/_components';

import type { PuzzleSolutionStepApi } from '../_hooks/use-puzzle-solution-step';
import { PuzzleSolutionFields } from './PuzzleSolutionFields';
import { PuzzleSolutionSkeleton } from './PuzzleSolutionSkeleton';

type Props = {
  /** The create flow's steps. Editing a published puzzle has none. */
  stepIndicator?: ReactNode;
  step: PuzzleSolutionStepApi;
  onContinue: () => void;
  continueLabel: string;
  onBack: () => void;
  backLabel: string;
  /**
   * Shown under the step's buttons: the create flow's server-draft controls
   * (save bar, conflict dialog, why Continue stopped). The edit flow has no
   * server draft and passes nothing.
   */
  draftBar?: ReactNode;
};

/**
 * The rendering half of the puzzle solution step, shared by the create and
 * edit flows.
 *
 * @description
 * `usePuzzleSolutionStep` already unified the behaviour of the two forms;
 * this is the markup they have in common — the pre-hydration skeleton, the
 * error banner, the fields, and the unsaved-changes dialog. What genuinely
 * differs is the two callers' business: which sessionStorage slot the draft
 * lives in, and what the two buttons do and are called.
 *
 * Rendering the skeleton before `step.ready` is not cosmetic: the draft lives
 * in sessionStorage, which is empty during SSR, so hydrating the real fields
 * from a lazy initializer would mismatch. Same rationale as
 * `CreateDetailsForm`.
 */
export function PuzzleSolutionFormBody({
  stepIndicator,
  step,
  onContinue,
  continueLabel,
  onBack,
  backLabel,
  draftBar,
}: Props) {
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
          onBack={onBack}
          backLabel={backLabel}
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
