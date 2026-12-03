import { StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { calculateAnswerAccuracy } from "@blindfold-chess/features/common";

import {
  PracticeResultScreen,
  PracticeStatsResultCard,
} from "../../../../components";
import { AlgebraicNotationProblemList } from "../../../../features/algebraic-notation/components";
import { parseAnswers } from "../../../../features/algebraic-notation/lib/result-params";
import { PracticeArticlesSection } from "../../../../features/learn/RequiredKnowledgeSection";
import { parseIntParam } from "../../../../lib/route-params";
import { spacing } from "../../../../theme";

/**
 * Laid out as the challenge modules' results: the score card on the
 * accuracy bar with "Accuracy: 80.0% (4/5)" under it, the problem details
 * (each question's position, choices and explanation; the wrong ones open)
 * and the article the exercise builds on ("Related Learning" on the web).
 * The quiz is untimed, so there is no average time, and nothing is
 * recorded, so there is no record status or sign-in row.
 */
export default function AlgebraicNotationResult() {
  const params = useLocalSearchParams<{
    score: string;
    total: string;
    data?: string;
  }>();
  const total = parseIntParam(params.total, { fallback: 0 });
  const score = Math.min(parseIntParam(params.score, { fallback: 0 }), total);
  const answers = parseAnswers(params.data);

  return (
    <PracticeResultScreen setupHref="/practice/algebraic-notation">
      <View style={styles.stack}>
        <PracticeStatsResultCard
          result={{
            correctAnswers: score,
            totalQuestions: total,
            accuracy: calculateAnswerAccuracy(score, total),
            timeTaken: 0,
            averageTime: 0,
          }}
          hideAverageTime
        />
        <AlgebraicNotationProblemList answers={answers} />
        <PracticeArticlesSection
          menuType="algebraic_notation"
          placement="result"
        />
      </View>
    </PracticeResultScreen>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: spacing.lg,
  },
});
