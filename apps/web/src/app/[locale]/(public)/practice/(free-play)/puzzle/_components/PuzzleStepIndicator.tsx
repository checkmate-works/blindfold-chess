'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { StepIndicator } from '@/app/[locale]/(public)/practice/(free-play)/_components/StepIndicator';

type CreateStep = 'position' | 'solution' | 'details';
type EditStep = 'position' | 'solution' | 'preview';

/**
 * The create flow asks for the title, description and tags on its last step.
 * The edit flow has them around the board on its first, and ends on a
 * read-only preview.
 */
const FLOW_STEPS = {
  create: ['position', 'solution', 'details'],
  edit: ['position', 'solution', 'preview'],
} as const satisfies { create: CreateStep[]; edit: EditStep[] };

type Props = { flow: 'create'; current: CreateStep } | { flow: 'edit'; current: EditStep };

/**
 * The puzzle authoring steps, bound to this feature's translation namespace.
 * The three-step sibling of position-memory's two-step
 * `PositionMemoryStepIndicator`; both render through the shared
 * `StepIndicator`.
 */
export function PuzzleStepIndicator({ flow, current }: Props) {
  const t = useTranslations('practice.puzzle.create');

  const labels: Record<CreateStep | EditStep, string> = {
    position: t('stepPosition'),
    solution: t('stepSolution'),
    details: t('stepDetails'),
    preview: t('stepPreview'),
  };

  return (
    <StepIndicator
      ariaLabel={t('stepIndicatorLabel')}
      current={current}
      steps={FLOW_STEPS[flow].map((key) => ({ key, label: labels[key] }))}
    />
  );
}
