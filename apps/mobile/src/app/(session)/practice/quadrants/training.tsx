import { useCallback } from "react";
import { StyleSheet } from "react-native";
import { useLocalSearchParams } from "expo-router";

import {
  TRAINING_BATCH_SIZE,
  useBatchTrainingSession,
} from "@blindfold-chess/features/practice-session";
import {
  checkQuadrantAnswer,
  generateQuadrantQuestionBatch,
  getCorrectQuadrant,
  quadrantFeedbackDuration,
} from "@blindfold-chess/features/quadrants";
import type {
  QuadrantId,
  QuadrantQuestion,
} from "@blindfold-chess/features/quadrants";
import { isBoardOrientation } from "@blindfold-chess/types";

import { PracticeTrainingScreen } from "../../../../components";
import { useCloseSession } from "../../../../navigation/use-close-session";
import {
  QuestionBoard,
  QuestionLead,
} from "../../../../features/quadrants/components";
import { answerHaptics } from "../../../../lib/haptics";
import { spacing } from "../../../../theme";

/**
 * Untimed quadrants drill: no clock and no lives, from the side picked on
 * the setup screen. As in the timed run, the board marks the right quarter
 * (and a wrong pick) while the feedback shows.
 */
export default function QuadrantsTraining() {
  const { close } = useCloseSession();
  const params = useLocalSearchParams<{ orientation: string }>();
  const orientation = isBoardOrientation(params.orientation)
    ? params.orientation
    : "white";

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
    generateBatch: () =>
      generateQuadrantQuestionBatch(TRAINING_BATCH_SIZE, orientation),
    checkAnswer: (question, selectedQuadrant) =>
      checkQuadrantAnswer(question.square, selectedQuadrant),
    feedbackDelayMs: quadrantFeedbackDuration,
  });

  const onAnswer = useCallback(
    (selectedQuadrant: QuadrantId) =>
      handleAnswer(selectedQuadrant, false, answerHaptics),
    [handleAnswer],
  );

  const answered =
    showResult && lastAnswer && !lastAnswer.skipped ? lastAnswer : null;

  return (
    <PracticeTrainingScreen
      isReady={hasQuestions && currentQuestion !== null}
      correctCount={correctCount}
      incorrectCount={incorrectCount}
      onEnd={close}
      challengeHref={{
        pathname: "/practice/quadrants/session",
        params: { orientation },
      }}
      bodyStyle={styles.body}
      lead={<QuestionLead question={currentQuestion} />}
      board={
        <QuestionBoard
          question={currentQuestion}
          correctQuadrant={
            answered ? getCorrectQuadrant(answered.question.square) : null
          }
          wrongQuadrant={
            answered && !answered.correct ? answered.userAnswerData : null
          }
          onAnswer={onAnswer}
          disabled={showResult}
        />
      }
    />
  );
}

/**
 * Stacked from the top with the score and End right under the board, as
 * the web's training page (its p-6 around the play area).
 */
const styles = StyleSheet.create({
  body: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
});
