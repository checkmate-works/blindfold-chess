'use client';

import type { SquareColor } from '@blindfold-chess/features/square-colors';

import type { BoardTheme } from '@/lib/games/board-themes';
import { DEFAULT_BOARD_THEME } from '@/lib/games/board-themes';

import { AwaitingServerInputLock } from '@/app/[locale]/(public)/practice/(challenge)/_components/ChallengeAttemptGate';
import { ScoreCounter } from '@/app/[locale]/(public)/practice/(challenge)/_components/ScoreCounter';
import { ChallengeQuitControl } from '@/app/[locale]/(public)/practice/(challenge)/_components/session/ChallengeQuitControl';
import { ChallengeSessionVeil } from '@/app/[locale]/(public)/practice/(challenge)/_components/session/ChallengeSessionVeil';
import { ChallengeStatusHeader } from '@/app/[locale]/(public)/practice/(challenge)/_components/session/ChallengeStatusHeader';
import { SquareColorsQuestionPanel } from '@/app/[locale]/(public)/practice/(challenge)/square-colors/_components/SquareColorsQuestionPanel';

type Props = {
  currentSquare: string;
  /** The next square has not arrived from the server yet; input is off and the answered one keeps its feedback. */
  awaitingServer?: boolean;
  timeRemaining: number;
  timeLimit: number;
  showResult: boolean;
  lastAnswer: { correct: boolean; square: string } | null;
  onAnswer: (color: SquareColor) => void;
  boardTheme?: BoardTheme;
  countdown: number | null;
  correctCount: number;
  incorrectCount: number;
  isPaused: boolean;
  onTogglePause: () => void;
  remainingLives: number;
  maxLives: number;
  onQuitRequest: () => void;
  showQuitModal: boolean;
  onQuitConfirm: () => void;
  onQuitCancel: () => void;
};

export function SquareColorsPlaying({
  currentSquare,
  awaitingServer = false,
  timeRemaining,
  timeLimit,
  showResult,
  lastAnswer,
  onAnswer,
  boardTheme = DEFAULT_BOARD_THEME,
  countdown,
  correctCount,
  incorrectCount,
  isPaused,
  onTogglePause,
  remainingLives,
  maxLives,
  onQuitRequest,
  showQuitModal,
  onQuitConfirm,
  onQuitCancel,
}: Props) {
  const inputDisabled = showResult || countdown !== null || isPaused || awaitingServer;

  return (
    <div className="max-w-md mx-auto">
      <ChallengeSessionVeil
        isPaused={isPaused}
        onTogglePause={onTogglePause}
        className="px-8 pt-8 text-center"
      >
        <div className="mb-6">
          <ChallengeStatusHeader
            className="flex justify-between items-center mt-2"
            remainingLives={remainingLives}
            maxLives={maxLives}
            isPaused={isPaused}
            onTogglePause={onTogglePause}
            pauseDisabled={countdown !== null || showResult}
            timeRemaining={timeRemaining}
            timeLimit={timeLimit}
          />
        </div>

        <AwaitingServerInputLock active={awaitingServer}>
          <SquareColorsQuestionPanel
            currentSquare={currentSquare}
            lastAnswer={lastAnswer}
            onAnswer={onAnswer}
            boardTheme={boardTheme}
            disabled={inputDisabled}
            countdown={countdown}
          />
        </AwaitingServerInputLock>

        <ScoreCounter correct={correctCount} incorrect={incorrectCount} className="mt-8" />
      </ChallengeSessionVeil>

      <ChallengeQuitControl
        onQuitRequest={onQuitRequest}
        showQuitModal={showQuitModal}
        onQuitConfirm={onQuitConfirm}
        onQuitCancel={onQuitCancel}
      />
    </div>
  );
}
