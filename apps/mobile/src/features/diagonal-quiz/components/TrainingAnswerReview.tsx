import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { Square } from "@blindfold-chess/types";

import { fontSize, fontWeight, spacing, useTheme } from "../../../theme";
import {
  DiagonalAnswerComparison,
  type DiagonalAnswer,
} from "./DiagonalAnswerComparison";
import { DiagonalBoard } from "./DiagonalBoard";

type TrainingAnswerReviewProps = {
  square: Square;
  correctDiagonal: string;
  correctAntiDiagonal: string;
  /**
   * What the player entered, with whether each half was right. Absent for a
   * skipped question, which shows only the answer.
   */
  userAnswer?: DiagonalAnswer;
};

/**
 * The board's edge here. The web's 320 is kept smaller so the review fits
 * an iPhone 17 above the bottom bar that holds Next Problem.
 */
const BOARD_SIZE = 280;

/**
 * What diagonal-quiz training shows in place of the question after a wrong
 * or skipped answer, as the web's result views: the question title, the
 * board with both lines tinted, 24 below it the answer cards the
 * challenge result's Problem Details use too (a skip shows the correct
 * lines alone). Training waits on Next
 * Problem instead of moving on, so the player can study the answer; that
 * button is not drawn here but in the training frame's bottom bar
 * (`PracticeTrainingScreen`'s `feedbackAction`), in place of "Take the
 * Challenge", so the two never stand as equal full-width choices.
 */
export function TrainingAnswerReview({
  square,
  correctDiagonal,
  correctAntiDiagonal,
  userAnswer,
}: TrainingAnswerReviewProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <View style={styles.container}>
      <Text style={[styles.title, { color: colors.foreground }]}>
        {t("diagonalQuiz.session.question", { square })}
      </Text>

      <DiagonalBoard square={square} maxSize={BOARD_SIZE} />

      <View style={styles.answer}>
        <DiagonalAnswerComparison
          correctDiagonal={correctDiagonal}
          correctAntiDiagonal={correctAntiDiagonal}
          answer={userAnswer}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
  },
  // The web's question title: `text-base font-medium mb-4`.
  title: {
    fontSize: fontSize.md,
    lineHeight: 24,
    fontWeight: fontWeight.medium,
    textAlign: "center",
    marginBottom: spacing.md,
  },
  // The web's `mt-6` above the answers.
  answer: {
    marginTop: spacing.lg,
  },
});
