import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import {
  COORDINATE_QUIZ_FEEDBACK_MS,
  checkAnswer,
  generateCoordinateTrainingBatch,
} from "@blindfold-chess/features/coordinate-quiz";
import {
  TRAINING_BATCH_SIZE,
  useBatchTrainingSession,
} from "@blindfold-chess/features/practice-session";
import type { Square } from "@blindfold-chess/types";

import { PracticeTrainingScreen } from "../../../../components";
import {
  QuizBoard,
  QuizTurnIndicator,
  StartingPositionSwitch,
} from "../../../../features/coordinate-quiz/components";
import { useTrainingBoardSettings } from "../../../../features/coordinate-quiz/hooks";
import { BOARD_ORIENTATIONS } from "../../../../features/coordinate-quiz/lib/types";
import type {
  BoardOrientation,
  CoordinateQuestion,
} from "../../../../features/coordinate-quiz/lib/types";
import { answerHaptics } from "../../../../lib/haptics";
import { parseEnumParam } from "../../../../lib/route-params";
import { useCloseSession } from "../../../../navigation/use-close-session";
import { spacing } from "../../../../theme";

/**
 * Untimed coordinate quiz: the session's board and target, with no clock
 * and no end other than the player's (the web's `/coordinate-quiz/training`).
 */
export default function CoordinateQuizTraining() {
  const { close } = useCloseSession("/practice/coordinate-quiz");
  const params = useLocalSearchParams<{ orientation: string }>();
  const orientation = parseEnumParam<BoardOrientation>(
    params.orientation,
    BOARD_ORIENTATIONS,
    "white",
  );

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
    generateBatch: (size) => generateCoordinateTrainingBatch(orientation, size),
    checkAnswer: (question, square) =>
      checkAnswer(square, question.targetSquare),
    feedbackDelayMs: COORDINATE_QUIZ_FEEDBACK_MS,
  });

  const {
    settings: trainingBoard,
    updateSettings: updateTrainingBoard,
    isLoaded: trainingBoardLoaded,
  } = useTrainingBoardSettings();
  const onShowStartingPositionChange = useCallback(
    (show: boolean) => updateTrainingBoard({ showStartingPosition: show }),
    [updateTrainingBoard],
  );

  const onSquarePress = useCallback(
    (square: Square) => handleAnswer(square, false, answerHaptics),
    [handleAnswer],
  );

  const answered =
    showResult && lastAnswer?.skipped === false ? lastAnswer : null;

  return (
    <PracticeTrainingScreen
      // Waits for the stored switch too, so a board the player left with
      // the pieces on does not draw empty first and fill a moment later.
      isReady={hasQuestions && currentQuestion !== null && trainingBoardLoaded}
      correctCount={correctCount}
      incorrectCount={incorrectCount}
      onEnd={close}
      challengeHref={{
        pathname: "/practice/coordinate-quiz/session",
        params: { orientation },
      }}
      bodyStyle={styles.body}
      lead={
        <View style={styles.turnRow}>
          <QuizTurnIndicator question={currentQuestion} />
        </View>
      }
      board={
        <QuizBoard
          question={currentQuestion}
          answeredSquare={answered?.userAnswerData ?? null}
          answerCorrect={answered?.correct ?? false}
          onSquarePress={onSquarePress}
          showStartingPosition={trainingBoard.showStartingPosition}
        />
      }
    >
      <StartingPositionSwitch
        value={trainingBoard.showStartingPosition}
        onChange={onShowStartingPositionChange}
      />
    </PracticeTrainingScreen>
  );
}

const styles = StyleSheet.create({
  // The turn row and the board sit at the foot of the room left above the
  // switch, so the switch is directly under the board it dresses; centred,
  // the board stood apart from it by half that room.
  body: {
    flex: 1,
    justifyContent: "flex-end",
  },
  turnRow: {
    alignItems: "center",
    marginBottom: spacing.md,
  },
});
