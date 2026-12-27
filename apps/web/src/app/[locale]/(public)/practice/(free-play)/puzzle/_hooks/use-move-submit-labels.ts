'use client';

import { useMemo } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import type { SolutionLineEnd } from '@blindfold-chess/features/puzzle';

export type MoveSubmitLabels = {
  positionInvalid: string;
  invalidMove: string;
  /** Why no move can follow the line, by the way it ended. */
  lineEnded: Record<Exclude<SolutionLineEnd, 'open'>, string>;
};

export function useMoveSubmitLabels(): MoveSubmitLabels {
  const t = useTranslations('practice.puzzle.create');
  const tPlay = useTranslations('play');
  return useMemo(
    () => ({
      positionInvalid: t('positionInvalid'),
      invalidMove: tPlay('invalidMove'),
      lineEnded: {
        checkmate: t('checkmateReached'),
        noMoves: t('noMovesLeft'),
        full: t('maxMovesReached'),
      },
    }),
    [t, tPlay]
  );
}
