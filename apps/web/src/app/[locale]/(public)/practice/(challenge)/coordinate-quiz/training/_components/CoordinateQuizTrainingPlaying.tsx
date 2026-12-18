'use client';

import type { Square } from '@blindfold-chess/types';

import { TrainingFooter } from '@/app/[locale]/(public)/practice/(challenge)/_components/TrainingFooter';
import type { Locale } from '@/app/[locale]/_lib/types';

import { CoordinateQuizGameBoard } from '../../_components/CoordinateQuizGameBoard';
import type { BoardOrientation, CoordinateQuestion } from '../../_lib/types';
import { StartingPositionSwitch } from './StartingPositionSwitch';

type Props = {
  locale: Locale;
  /** The orientation this session runs on, carried into the challenge CTA. */
  boardOrientation: BoardOrientation;
  currentQuestion: CoordinateQuestion | null;
  correctAnswers: number;
  wrongAnswers: number;
  lastClickedSquare: Square | null;
  showFeedback: boolean;
  isCorrect: boolean;
  onSquareClick: (square: Square) => void;
  onEndTraining: () => void;
  /** Whether the starting position's pieces stand behind the board. */
  showStartingPosition: boolean;
  onShowStartingPositionChange: (show: boolean) => void;
};

export function CoordinateQuizTrainingPlaying({
  locale,
  boardOrientation,
  currentQuestion,
  correctAnswers,
  wrongAnswers,
  lastClickedSquare,
  showFeedback,
  isCorrect,
  onSquareClick,
  onEndTraining,
  showStartingPosition,
  onShowStartingPositionChange,
}: Props) {
  return (
    <div>
      {/* No space under the board: the switch below belongs to it, and sits
          12px under it with the score 8px further down. */}
      <div className="-mx-4 px-8 pt-8 text-center overflow-hidden sm:mx-0">
        <div className="max-w-md mx-auto relative">
          <div className="-mx-8 sm:mx-0">
            <CoordinateQuizGameBoard
              currentQuestion={currentQuestion}
              onSquareClick={onSquareClick}
              lastClickedSquare={lastClickedSquare}
              showFeedback={showFeedback}
              isCorrect={isCorrect}
              countdown={null}
              showStartingPosition={showStartingPosition}
            />
          </div>
        </div>
      </div>

      <TrainingFooter
        correct={correctAnswers}
        incorrect={wrongAnswers}
        onEndTraining={onEndTraining}
        // Carries the orientation across: the CTA drops the player straight
        // into a session, so a bare URL would silently start a white-board run.
        challengeHref={`/${locale}/practice/coordinate-quiz/challenge/session?orientation=${boardOrientation}`}
        scoreClassName="mt-2"
        aboveScore={
          <div className="mt-3">
            <StartingPositionSwitch
              checked={showStartingPosition}
              onChange={onShowStartingPositionChange}
            />
          </div>
        }
      />
    </div>
  );
}
