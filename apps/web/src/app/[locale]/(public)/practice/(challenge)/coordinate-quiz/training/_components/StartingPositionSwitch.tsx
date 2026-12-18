'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import {
  toggleKnobClass,
  toggleTrackClass,
} from '@/app/[locale]/_components/toggle-switch-classes';

type Props = {
  checked: boolean;
  onChange: (checked: boolean) => void;
};

/**
 * "Show starting position": the labelled switch under the training board
 * that puts the starting position's pieces behind the quiz.
 *
 * The label is inside the button, so the words are part of the click target
 * and the accessible name, and the whole control is at least 44px tall for a
 * thumb. It sits on the training screen rather than in the setup form
 * because it applies to training only; the reason is on
 * `useCoordinateQuizTrainingBoard`.
 */
export function StartingPositionSwitch({ checked, onChange }: Props) {
  const t = useTranslations('practice.coordinateQuiz');

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="inline-flex min-h-11 cursor-pointer touch-manipulation items-center gap-3 rounded-md px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span>{t('showStartingPosition')}</span>
      <span aria-hidden="true" className={`shrink-0 ${toggleTrackClass('accent', checked)}`}>
        <span className={toggleKnobClass('accent', checked)} />
      </span>
    </button>
  );
}
