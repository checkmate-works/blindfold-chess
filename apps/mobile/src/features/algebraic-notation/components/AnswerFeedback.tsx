import { View, Text, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import {
  type AlgebraicNotationQuestion,
  isCorrectAnswer,
} from "@blindfold-chess/features/algebraic-notation";

import {
  useTheme,
  fontSize,
  fontWeight,
  spacing,
  monoFont,
} from "../../../theme";
import { QuestionExplanation } from "./QuestionExplanation";

type AnswerFeedbackProps = {
  question: AlgebraicNotationQuestion;
  selectedAnswer: string;
};

/**
 * The web's answer review: the verdict in green or red, centred, with the
 * correct answer under it after a wrong pick (after a right one it would
 * only repeat the choice the green border already marks); then the
 * explanation (`QuestionExplanation`).
 */
export function AnswerFeedback({
  question,
  selectedAnswer,
}: AnswerFeedbackProps) {
  const { t } = useTranslation();
  const { colors, feedbackColors } = useTheme();
  const correct = isCorrectAnswer(question, selectedAnswer);

  return (
    <View style={styles.container}>
      <View style={styles.verdict}>
        <Text
          style={[
            styles.verdictText,
            { color: correct ? feedbackColors.success : feedbackColors.error },
          ]}
        >
          {correct
            ? t("algebraicNotation.session.correct")
            : t("algebraicNotation.session.incorrect")}
        </Text>
        {!correct && (
          <Text style={[styles.answerText, { color: colors.mutedForeground }]}>
            {t("algebraicNotation.session.correctAnswerIs")}{" "}
            <Text style={styles.answerValue}>{question.correctAnswer}</Text>
          </Text>
        )}
      </View>

      <QuestionExplanation question={question} />
    </View>
  );
}

const styles = StyleSheet.create({
  // `gap-6` between the verdict and the explanation.
  container: {
    gap: spacing.lg,
  },
  verdict: {
    alignItems: "center",
  },
  // `text-lg font-semibold`; `mb-2` before the correct answer.
  verdictText: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
  },
  answerText: {
    marginTop: spacing.sm,
    fontSize: fontSize.sm,
    textAlign: "center",
  },
  answerValue: {
    fontFamily: monoFont,
    fontWeight: fontWeight.bold,
  },
});
