import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import type { RankJourney } from '@blindfold-chess/features/dojo-journey';
import { BELT_COLOR_HEX } from '@blindfold-chess/features/dojo-ranks';
import {
  IoBookOutline,
  IoFlagOutline,
  IoSchoolOutline,
  IoStopwatchOutline,
  IoTrophyOutline,
} from 'react-icons/io5';

import { type NextStep, nextStepOf } from '@/app/[locale]/(public)/dojo/_lib/next-step';
import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';

import {
  BELT_TINT_BG_CLASSES,
  BELT_TINT_HOVER_CLASSES,
  BELT_TINT_TEXT_CLASSES,
  beltTintVars,
} from './belt-style';

const STEP_ICONS: Record<NextStep['kind'], typeof IoBookOutline> = {
  guide: IoBookOutline,
  challenge: IoStopwatchOutline,
  score: IoTrophyOutline,
  exam: IoSchoolOutline,
  game: IoFlagOutline,
};

/**
 * The dojo's one button, on the next goal's card under its stages, as the
 * app's `NextStepButton`: straight into the first thing of the rank not done
 * yet (`nextStepOf`). The stage cells over it open a stage's whole list, for
 * a player who wants to choose; this is for one who wants to go on.
 *
 * It wears the belt's wash and border rather than the site's primary: the
 * card already wears the belt, and the 2kyu belt is green, so a green button
 * on another rank's card would read as 2kyu's.
 *
 * Renders nothing when no step is left.
 */
export async function NextStepButton({
  locale,
  journey,
}: {
  locale: string;
  journey: RankJourney;
}) {
  const [tDojo, tRanks, tGuides] = await Promise.all([
    getTranslations({ locale, namespace: 'dojo' }),
    getTranslations({ locale, namespace: 'ranks' }),
    getTranslations({ locale, namespace: 'guides' }),
  ]);
  const step = nextStepOf(journey, {
    locale,
    tDojo,
    tRanks,
    guidesPages: tGuides.raw('pages') as Record<string, unknown>,
  });
  if (!step) return null;
  const Icon = STEP_ICONS[step.kind];

  return (
    <Link
      href={step.href}
      data-testid="dojo-next-step"
      className={`flex min-h-12 items-center justify-center gap-2 rounded-lg border px-4 py-2 text-center text-[15px] font-semibold transition-colors ${BELT_TINT_BG_CLASSES} ${BELT_TINT_TEXT_CLASSES} ${BELT_TINT_HOVER_CLASSES} ${FOCUS_RING_CLASSES}`}
      style={{ ...beltTintVars(journey.rank), borderColor: BELT_COLOR_HEX[journey.rank] }}
    >
      <Icon aria-hidden="true" className="size-[18px] shrink-0" />
      {step.label}
    </Link>
  );
}
