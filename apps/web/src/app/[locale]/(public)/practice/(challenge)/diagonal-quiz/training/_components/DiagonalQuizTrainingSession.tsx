'use client';

import { useCallback, useMemo } from 'react';

import { FEEDBACK_FLASH_MS, generateSquareSequence } from '@blindfold-chess/features/common';
import {
  EXCLUDED_QUIZ_SQUARES,
  getDiagonals,
  isValidDiagonalAnswer,
  normalizeDiagonal,
} from '@blindfold-chess/features/diagonal-quiz';
import {
  TRAINING_BATCH_SIZE,
  useBatchTrainingSession,
} from '@blindfold-chess/features/practice-session';
import type { Square } from '@blindfold-chess/types';

import { useTrainingSessionShell } from '@/app/[locale]/(public)/practice/(challenge)/_hooks/use-training-session-shell';
import { PAGE_PANEL_SCROLL_MARGIN } from '@/app/[locale]/_components/PagePanel';
import type { Locale } from '@/app/[locale]/_lib/types';

import { DiagonalQuizPlaySkeleton } from '../../_components/DiagonalQuizPlaySkeleton';
import { DiagonalQuizTrainingPlaying } from './DiagonalQuizTrainingPlaying';

type Props = {
  locale: Locale;
};

export default function DiagonalQuizTrainingSession({ locale }: Props) {
  const {
    currentQuestion: currentSquare,
    hasQuestions,
    showResult,
    lastAnswer,
    correctCount,
    incorrectCount,
    handleAnswer,
    handleSkip,
    handleNextAfterSkip,
    handleNextAfterIncorrect,
  } = useBatchTrainingSession<Square, { diagonalAnswer: string; antiDiagonalAnswer: string }>({
    batchSize: TRAINING_BATCH_SIZE,
    generateBatch: () =>
      generateSquareSequence(TRAINING_BATCH_SIZE, Math.random, EXCLUDED_QUIZ_SQUARES),
    checkAnswer: (square, { diagonalAnswer, antiDiagonalAnswer }) => {
      const { diagonal, antiDiagonal } = getDiagonals(square);

      const diagonalValid = isValidDiagonalAnswer(diagonalAnswer);
      const antiDiagonalValid = isValidDiagonalAnswer(antiDiagonalAnswer);

      const diagonalCorrect =
        diagonalValid && normalizeDiagonal(diagonalAnswer) === normalizeDiagonal(diagonal);
      const antiDiagonalCorrect =
        antiDiagonalValid &&
        normalizeDiagonal(antiDiagonalAnswer) === normalizeDiagonal(antiDiagonal);

      return diagonalCorrect && antiDiagonalCorrect;
    },
    feedbackDelayMs: (isCorrect) =>
      isCorrect ? FEEDBACK_FLASH_MS.correct : FEEDBACK_FLASH_MS.incorrect,
    skipAutoAdvance: false,
    incorrectAutoAdvance: false,
  });

  const { sessionElementId, realignSession, handleEndTraining } = useTrainingSessionShell({
    locale,
    slug: 'diagonal-quiz',
  });

  const onAnswer = useCallback(
    (diagonalAnswer: string, antiDiagonalAnswer: string) => {
      handleAnswer({ diagonalAnswer, antiDiagonalAnswer });
    },
    [handleAnswer]
  );

  const onSkip = useCallback(() => {
    handleSkip();
  }, [handleSkip]);

  const onNextAfterSkip = useCallback(() => {
    handleNextAfterSkip();
    realignSession();
  }, [handleNextAfterSkip, realignSession]);

  const onNextAfterIncorrect = useCallback(() => {
    handleNextAfterIncorrect();
    realignSession();
  }, [handleNextAfterIncorrect, realignSession]);

  const lastAnswerForDisplay = useMemo(() => {
    if (!lastAnswer) return null;
    const { diagonal, antiDiagonal } = getDiagonals(lastAnswer.question);
    return {
      correct: lastAnswer.correct,
      question: lastAnswer.question,
      correctDiagonal: diagonal,
      correctAntiDiagonal: antiDiagonal,
      skipped: lastAnswer.skipped,
      userDiagonal: lastAnswer.userAnswerData?.diagonalAnswer,
      userAntiDiagonal: lastAnswer.userAnswerData?.antiDiagonalAnswer,
    };
  }, [lastAnswer]);

  // Show loading state while squares are being generated
  if (!hasQuestions || !currentSquare) {
    return (
      <div id={sessionElementId} className={`min-h-screen ${PAGE_PANEL_SCROLL_MARGIN}`}>
        <DiagonalQuizPlaySkeleton />
      </div>
    );
  }

  return (
    <div id={sessionElementId} className={`min-h-screen ${PAGE_PANEL_SCROLL_MARGIN}`}>
      <DiagonalQuizTrainingPlaying
        locale={locale}
        currentSquare={currentSquare}
        showResult={showResult}
        lastAnswer={lastAnswerForDisplay}
        onAnswer={onAnswer}
        onSkip={onSkip}
        onNextAfterSkip={onNextAfterSkip}
        onNextAfterIncorrect={onNextAfterIncorrect}
        correctCount={correctCount}
        incorrectCount={incorrectCount}
        onEndTraining={handleEndTraining}
      />
    </div>
  );
}
