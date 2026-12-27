"use client";

import {
  type UseDiagonalQuestionInputReturn,
  useDiagonalQuestionInput,
} from "./use-diagonal-question-input";
import {
  type UseDiagonalQuizSessionConfig,
  type UseDiagonalQuizSessionReturn,
  useDiagonalQuizSession,
} from "./use-diagonal-quiz-session";

export type UseDiagonalQuizReturn = {
  session: UseDiagonalQuizSessionReturn;
  input: UseDiagonalQuestionInputReturn;
};

/**
 * Composite screen hook for the diagonal quiz: wires the timed session and
 * the two-diagonal input together so screens are pure rendering. Input is
 * dropped during the pre-game countdown.
 */
export function useDiagonalQuiz(
  config: UseDiagonalQuizSessionConfig,
): UseDiagonalQuizReturn {
  const session = useDiagonalQuizSession(config);
  const { currentSquare, countdown, showFeedback, handleAnswer } = session;

  const input = useDiagonalQuestionInput({
    currentSquare,
    showResult: showFeedback,
    disabled: countdown !== null,
    onAnswer: handleAnswer,
  });

  return { session, input };
}
