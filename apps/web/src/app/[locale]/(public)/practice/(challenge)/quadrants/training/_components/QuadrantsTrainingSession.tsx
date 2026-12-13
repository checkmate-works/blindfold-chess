'use client';

import { useCallback } from 'react';

import {
  TRAINING_BATCH_SIZE,
  useBatchTrainingSession,
} from '@blindfold-chess/features/practice-session';
import type {
  BoardOrientation,
  QuadrantId,
  QuadrantQuestion,
} from '@blindfold-chess/features/quadrants';
import {
  checkQuadrantAnswer,
  generateQuadrantQuestionBatch,
  quadrantFeedbackDuration,
} from '@blindfold-chess/features/quadrants';

import { useTrainingSessionShell } from '@/app/[locale]/(public)/practice/(challenge)/_hooks/use-training-session-shell';
import { PAGE_PANEL_SCROLL_MARGIN } from '@/app/[locale]/_components/PagePanel';
import type { Locale } from '@/app/[locale]/_lib/types';

import { QuadrantsPlaySkeleton } from '../../_components/QuadrantsPlaySkeleton';
import { QuadrantsTrainingPlaying } from './QuadrantsTrainingPlaying';

type Props = {
  locale: Locale;
  orientation: BoardOrientation;
};

export default function QuadrantsTrainingSession({ locale, orientation }: Props) {
  const {
    currentQuestion,
    hasQuestions,
    showResult,
    lastAnswer,
    correctCount,
    incorrectCount,
    handleAnswer,
  } = useBatchTrainingSession<QuadrantQuestion, QuadrantId>({
    batchSize: TRAINING_BATCH_SIZE,
    generateBatch: () => generateQuadrantQuestionBatch(TRAINING_BATCH_SIZE, orientation),
    checkAnswer: (question, selectedQuadrant) =>
      checkQuadrantAnswer(question.square, selectedQuadrant),
    feedbackDelayMs: quadrantFeedbackDuration,
  });

  const { sessionElementId, handleEndTraining } = useTrainingSessionShell({
    locale,
    slug: 'quadrants',
  });

  const onAnswer = useCallback(
    (selectedQuadrant: QuadrantId) => {
      handleAnswer(selectedQuadrant);
    },
    [handleAnswer]
  );

  if (!hasQuestions || !currentQuestion) {
    return (
      <div id={sessionElementId} className={`min-h-screen ${PAGE_PANEL_SCROLL_MARGIN}`}>
        <QuadrantsPlaySkeleton />
      </div>
    );
  }

  return (
    <div id={sessionElementId} className={`min-h-screen ${PAGE_PANEL_SCROLL_MARGIN}`}>
      <QuadrantsTrainingPlaying
        currentQuestion={currentQuestion}
        showResult={showResult}
        lastAnswer={lastAnswer}
        onAnswer={onAnswer}
        correctCount={correctCount}
        incorrectCount={incorrectCount}
        onEndTraining={handleEndTraining}
        locale={locale}
      />
    </div>
  );
}
