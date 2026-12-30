'use client';

import type { PositionAccuracy } from '@blindfold-chess/features/common';

import { type BoardTheme, DEFAULT_BOARD_THEME } from '@/lib/games/board-themes';

import { ProblemResultActions } from '@/app/[locale]/(public)/practice/(free-play)/_components/ProblemResultActions';
import { RecreationComparison } from '@/app/[locale]/(public)/practice/(free-play)/_components/RecreationComparison';
import { PieceRecreationProgress } from '@/app/[locale]/(public)/practice/_components/PieceRecreationProgress';
import type { PositionData } from '@/app/[locale]/(public)/practice/_lib/types';

/** What a module's per-problem result is given: everything but the module's own namespace. */
export type ProblemResultProps = {
  accuracy: PositionAccuracy;
  originalPosition: PositionData;
  recreatedPosition: string;
  currentProblemIndex: number;
  totalProblems: number;
  boardTheme?: BoardTheme;
  showCoordinates?: boolean;
  isTutorial?: boolean;
  onNextProblem: () => void;
  onViewResults: () => void;
  onFinishTutorial?: () => void;
};

type Props = ProblemResultProps & {
  /** Practice module namespace, used for the heading and forwarded to all three sections. */
  namespace: string;
};

/**
 * What a piece-recreation drill shows after a problem: the accuracy summary,
 * how much of the position was rebuilt, the two boards side by side (each with
 * its FEN to copy or analyse on Lichess), and the button that moves on.
 *
 * The FEN drill and position memory each render this same sequence and hand
 * the same props down to the same three components — including the "was that
 * the last problem?" arithmetic, which is about the session rather than about
 * either module. Only the namespace the labels are read from differs, so that
 * is the callers' to supply.
 */
export function ProblemRecreationSections({
  namespace,
  accuracy,
  originalPosition,
  recreatedPosition,
  currentProblemIndex,
  totalProblems,
  boardTheme = DEFAULT_BOARD_THEME,
  showCoordinates = true,
  isTutorial = false,
  onNextProblem,
  onViewResults,
  onFinishTutorial,
}: Props) {
  const isLastProblem = currentProblemIndex >= totalProblems - 1;

  return (
    <div className="flex flex-col gap-6">
      <PieceRecreationProgress accuracy={accuracy} namespace={namespace} />

      <RecreationComparison
        namespace={namespace}
        originalPosition={originalPosition}
        recreatedPosition={recreatedPosition}
        boardTheme={boardTheme}
        showCoordinates={showCoordinates}
      />

      <ProblemResultActions
        namespace={namespace}
        isTutorial={isTutorial}
        isLastProblem={isLastProblem}
        onNextProblem={onNextProblem}
        onViewResults={onViewResults}
        onFinishTutorial={onFinishTutorial}
      />
    </div>
  );
}
