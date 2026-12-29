'use client';

import { useMemo } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import type { SolutionLineEnd } from '@blindfold-chess/features/puzzle';

/** Why no move can follow the line, by the way it ended. */
export type LineEndedLabels = Record<Exclude<SolutionLineEnd, 'open'>, string>;

export function useLineEndedLabels(): LineEndedLabels {
  const t = useTranslations('practice.puzzle.create');
  return useMemo(
    () => ({
      checkmate: t('checkmateReached'),
      noMoves: t('noMovesLeft'),
      full: t('maxMovesReached'),
    }),
    [t]
  );
}
