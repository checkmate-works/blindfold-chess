'use client';

import { AwaitingServerInputLock } from '@/app/[locale]/(public)/practice/(challenge)/_components/ChallengeAttemptGate';
import { ScoreCounter } from '@/app/[locale]/(public)/practice/(challenge)/_components/ScoreCounter';
import { ChallengeQuitControl } from '@/app/[locale]/(public)/practice/(challenge)/_components/session/ChallengeQuitControl';
import { ChallengeSessionVeil } from '@/app/[locale]/(public)/practice/(challenge)/_components/session/ChallengeSessionVeil';
import { ChallengeStatusHeader } from '@/app/[locale]/(public)/practice/(challenge)/_components/session/ChallengeStatusHeader';

import { LegalMovesQuestionPanel } from '../../_components/LegalMovesQuestionPanel';
import type { MoveQuestion } from '../../_lib/types';

type Props = {
  currentQuestion: MoveQuestion;
  /** The next question has not arrived from the server yet; input is off and the answered one keeps its feedback. */
  awaitingServer?: boolean;
  timeRemaining: number;
  timeLimit: number;
  timeElapsed: number;
  showResult: boolean;
  lastAnswer: {
    correct: boolean;
    userAnswer: boolean;
    isLegal: boolean;
  } | null;
  onAnswer: (answer: boolean) => void;
  getQuestion: (from: string, to: string) => string;
  countdown: number | null;
  correctCount: number;
  incorrectCount: number;
  isPaused?: boolean;
  onTogglePause?: () => void;
  remainingLives: number;
  maxLives: number;
  onQuitRequest: () => void;
  showQuitModal: boolean;
  onQuitConfirm: () => void;
  onQuitCancel: () => void;
};

export function LegalMovesPlaying({
  currentQuestion,
  awaitingServer = false,
  timeRemaining,
  timeLimit,
  timeElapsed,
  showResult,
  lastAnswer,
  onAnswer,
  getQuestion,
  countdown,
  correctCount,
  incorrectCount,
  isPaused = false,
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
    <div>
      <ChallengeSessionVeil
        isPaused={isPaused}
        onTogglePause={onTogglePause}
        className="px-8 pt-8 text-center"
      >
        <ChallengeStatusHeader
          className="mb-8 flex items-center justify-between"
          remainingLives={remainingLives}
          maxLives={maxLives}
          isPaused={isPaused}
          onTogglePause={onTogglePause}
          pauseDisabled={countdown !== null || showResult}
          timeRemaining={timeRemaining}
          timeLimit={timeLimit}
          timeElapsed={timeElapsed}
        />

        <AwaitingServerInputLock active={awaitingServer}>
          <LegalMovesQuestionPanel
            currentQuestion={currentQuestion}
            lastAnswer={lastAnswer}
            onAnswer={onAnswer}
            getQuestion={getQuestion}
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
