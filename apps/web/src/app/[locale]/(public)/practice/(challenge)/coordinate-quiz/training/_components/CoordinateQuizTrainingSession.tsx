'use client';

import { useCallback } from 'react';

import {
  COORDINATE_QUIZ_FEEDBACK_MS,
  generateCoordinateTrainingBatch,
} from '@blindfold-chess/features/coordinate-quiz';
import {
  TRAINING_BATCH_SIZE,
  useBatchTrainingSession,
} from '@blindfold-chess/features/practice-session';
import type { Square } from '@blindfold-chess/types';

import { useTrainingSessionShell } from '@/app/[locale]/(public)/practice/(challenge)/_hooks/use-training-session-shell';
import { PAGE_PANEL_SCROLL_MARGIN } from '@/app/[locale]/_components/PagePanel';
import type { Locale } from '@/app/[locale]/_lib/types';

import { CoordinateQuizPlaySkeleton } from '../../_components/CoordinateQuizPlaySkeleton';
import { useCoordinateQuizTrainingBoard } from '../../_hooks/use-coordinate-quiz-training-board';
import type { BoardOrientation, CoordinateQuestion } from '../../_lib/types';
import { checkAnswer } from '../../_lib/utils';
import { CoordinateQuizTrainingPlaying } from './CoordinateQuizTrainingPlaying';

type Props = {
  locale: Locale;
  boardOrientation: string;
};

/**
 * Untimed coordinate quiz. The session flow — the question list, the
 * right/wrong counters and the verdict flash before the next question — is
 * `useBatchTrainingSession`, the hook every other training screen on both
 * apps runs on, so this screen only maps its state onto the playing view.
 * Questions come from `generateCoordinateTrainingBatch`, which keeps a target
 * out of the previous `COORDINATE_RECENT_SQUARE_WINDOW` targets, the same
 * rule as the timed challenge and the mobile drill.
 */
export default function CoordinateQuizTrainingSession({
  locale,
  boardOrientation: initialBoardOrientation,
}: Props) {
  const boardOrientation = initialBoardOrientation as BoardOrientation;

  const {
    currentQuestion,
    hasQuestions,
    showResult,
    lastAnswer,
    correctCount,
    incorrectCount,
    handleAnswer,
  } = useBatchTrainingSession<CoordinateQuestion, Square>({
    batchSize: TRAINING_BATCH_SIZE,
    generateBatch: (size) => generateCoordinateTrainingBatch(boardOrientation, size),
    checkAnswer: (question, square) => checkAnswer(square, question.targetSquare),
    feedbackDelayMs: COORDINATE_QUIZ_FEEDBACK_MS,
  });

  const { sessionElementId, handleEndTraining } = useTrainingSessionShell({
    locale,
    slug: 'coordinate-quiz',
  });

  const { settings: trainingBoard, updateSettings: updateTrainingBoard } =
    useCoordinateQuizTrainingBoard();

  const handleSquareClick = useCallback((square: Square) => handleAnswer(square), [handleAnswer]);

  // The hook has a first render with no question; show the skeleton there.
  if (!hasQuestions || !currentQuestion) {
    return (
      <div id={sessionElementId} className={`min-h-screen ${PAGE_PANEL_SCROLL_MARGIN}`}>
        <CoordinateQuizPlaySkeleton showBoardSwitch />
      </div>
    );
  }

  const answered = showResult && lastAnswer?.skipped === false ? lastAnswer : null;

  return (
    <div id={sessionElementId} className={`min-h-screen ${PAGE_PANEL_SCROLL_MARGIN}`}>
      <CoordinateQuizTrainingPlaying
        locale={locale}
        boardOrientation={boardOrientation}
        currentQuestion={currentQuestion}
        correctAnswers={correctCount}
        wrongAnswers={incorrectCount}
        lastClickedSquare={answered?.userAnswerData ?? null}
        showFeedback={showResult}
        isCorrect={answered?.correct ?? false}
        onSquareClick={handleSquareClick}
        onEndTraining={handleEndTraining}
        showStartingPosition={trainingBoard.showStartingPosition}
        onShowStartingPositionChange={(show) => updateTrainingBoard({ showStartingPosition: show })}
      />
    </div>
  );
}
