'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { StepIndicator } from '@/app/[locale]/(public)/practice/(free-play)/_components/StepIndicator';

/** The title, description and tags are asked for on the last step. */
const STEPS = ['position', 'solution', 'details'] as const;

type Step = (typeof STEPS)[number];

/**
 * The steps that create a puzzle, bound to this feature's translation namespace.
 * The three-step sibling of position-memory's two-step
 * `PositionMemoryStepIndicator`; both render through the shared
 * `StepIndicator`. Editing a published puzzle has no steps (`EditPuzzleForm`).
 */
export function PuzzleStepIndicator({ current }: { current: Step }) {
  const t = useTranslations('practice.puzzle.create');

  const labels: Record<Step, string> = {
    position: t('stepPosition'),
    solution: t('stepSolution'),
    details: t('stepDetails'),
  };

  return (
    <StepIndicator
      ariaLabel={t('stepIndicatorLabel')}
      current={current}
      steps={STEPS.map((key) => ({ key, label: labels[key] }))}
    />
  );
}
