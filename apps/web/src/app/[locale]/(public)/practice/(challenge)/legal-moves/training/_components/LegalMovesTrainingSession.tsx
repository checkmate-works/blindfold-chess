'use client';

import { useCallback } from 'react';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import {
  TRAINING_BATCH_SIZE,
  useBatchTrainingSession,
} from '@blindfold-chess/features/practice-session';

import { useTrainingSessionShell } from '@/app/[locale]/(public)/practice/(challenge)/_hooks/use-training-session-shell';
import { PAGE_PANEL_SCROLL_MARGIN } from '@/app/[locale]/_components/PagePanel';
import type { Locale } from '@/app/[locale]/_lib/types';

import { LegalMovesPlaySkeleton } from '../../_components/LegalMovesPlaySkeleton';
import { generateBalancedMoveQuestions, isLegalMove } from '../../_lib/legal-moves-api';
import type { MoveQuestion, PieceType } from '../../_lib/types';
import { LegalMovesTrainingPlaying } from './LegalMovesTrainingPlaying';

type Props = {
  locale: Locale;
  selectedPieces: PieceType[];
  /** The `piece` the session is drilling, carried on into the challenge CTA. */
  selectedPiece: string;
};

export default function LegalMovesTrainingSession({
  locale,
  selectedPieces,
  selectedPiece,
}: Props) {
  const t = useTranslations('practice.legalMoves');

  const getQuestion = (from: string, to: string) => t('questionFormat', { from, to });

  const {
    currentQuestion,
    hasQuestions,
    showResult,
    lastAnswer,
    correctCount,
    incorrectCount,
    handleAnswer,
  } = useBatchTrainingSession<MoveQuestion, { userAnswer: boolean; isLegal: boolean }>({
    batchSize: TRAINING_BATCH_SIZE,
    generateBatch: () => generateBalancedMoveQuestions(TRAINING_BATCH_SIZE, selectedPieces),
    checkAnswer: (question, { userAnswer, isLegal }) => userAnswer === isLegal,
    feedbackDelayMs: 500,
  });

  const { sessionElementId, handleEndTraining } = useTrainingSessionShell({
    locale,
    slug: 'legal-moves',
  });

  const onAnswer = useCallback(
    (userAnswer: boolean) => {
      if (!currentQuestion) return;
      const isLegal = isLegalMove(currentQuestion.from, currentQuestion.to, currentQuestion.piece);
      handleAnswer({ userAnswer, isLegal });
    },
    [handleAnswer, currentQuestion]
  );

  // Show loading state while questions are being generated
  if (!hasQuestions || !currentQuestion) {
    return (
      <div id={sessionElementId} className={`min-h-screen ${PAGE_PANEL_SCROLL_MARGIN}`}>
        <LegalMovesPlaySkeleton />
      </div>
    );
  }

  return (
    <div id={sessionElementId} className={`min-h-screen ${PAGE_PANEL_SCROLL_MARGIN}`}>
      <LegalMovesTrainingPlaying
        locale={locale}
        selectedPiece={selectedPiece}
        currentQuestion={currentQuestion}
        showResult={showResult}
        lastAnswer={
          lastAnswer && !lastAnswer.skipped
            ? {
                correct: lastAnswer.correct,
                userAnswer: lastAnswer.userAnswerData.userAnswer,
                isLegal: lastAnswer.userAnswerData.isLegal,
              }
            : null
        }
        onAnswer={onAnswer}
        getQuestion={getQuestion}
        correctCount={correctCount}
        incorrectCount={incorrectCount}
        onEndTraining={handleEndTraining}
      />
    </div>
  );
}
