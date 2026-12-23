'use client';

import { BoardSkeleton, Button } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import type { RoutePlannerProblem } from '@blindfold-chess/features/route-planner';
import type { Square } from '@blindfold-chess/types';
import { FaRedo } from 'react-icons/fa';

import { useGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';

import { RoutePlannerProblemFeedback } from './RoutePlannerProblemFeedback';

type Props = {
  problem: RoutePlannerProblem;
  result: { success: boolean; shortestPath: Square[]; message?: string; skipped?: boolean };
  moves: Square[];
  onNextProblem: () => void;
  isTraining: boolean;
  isLastProblem: boolean;
  hideNextButton?: boolean;
};

export function RoutePlannerResultView({
  problem,
  result,
  moves,
  onNextProblem,
  isTraining,
  isLastProblem,
  hideNextButton = false,
}: Props) {
  const t = useTranslations('practice.routePlanner');
  const { preferences, isLoaded } = useGamePreferences();

  return (
    <div className="space-y-6">
      {/* Result is signaled by coloring the user's move strip inside the
          feedback (mirroring the challenge mode), not a text label. The text is
          kept here for screen readers only. */}
      <p className="sr-only" role="status">
        {result.message}
      </p>

      {!isLoaded ? (
        <div className="flex justify-center">
          <div className="w-full max-w-sm">
            <BoardSkeleton />
          </div>
        </div>
      ) : (
        <RoutePlannerProblemFeedback
          piece={problem.piece}
          start={problem.start}
          end={problem.end}
          moves={moves}
          shortestPath={result.shortestPath}
          success={result.success}
          skipped={result.skipped}
          boardTheme={preferences.boardTheme}
        />
      )}

      {!hideNextButton && (
        <div className="flex gap-4">
          <Button onClick={onNextProblem} variant="primary" size="lg" className="flex-1">
            <FaRedo className="mr-2" />
            {isTraining ? t('nextProblem') : isLastProblem ? t('finish') : t('nextProblem')}
          </Button>
        </div>
      )}
    </div>
  );
}
