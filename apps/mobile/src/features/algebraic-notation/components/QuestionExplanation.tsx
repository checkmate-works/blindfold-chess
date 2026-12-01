import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  type AlgebraicNotationQuestion,
  getQuestionExplanation,
} from "@blindfold-chess/features/algebraic-notation";

import {
  fontSize,
  fontWeight,
  spacing,
  useTheme,
  withAlpha,
} from "../../../theme";
import { useQuestionLocale } from "../hooks";

/**
 * A question's explanation bullets on the web's muted panel (`bg-muted/50`,
 * `bg-secondary` in dark mode), each bullet hanging so a wrapped line
 * starts under the text rather than under the dot. Shown after an answer in
 * the session and again in the result's problem details.
 */
export function QuestionExplanation({
  question,
}: {
  question: AlgebraicNotationQuestion;
}) {
  const { t } = useTranslation();
  const { colors, isDark } = useTheme();
  const locale = useQuestionLocale();

  return (
    <View
      style={[
        styles.explanation,
        {
          backgroundColor: isDark
            ? colors.secondary
            : withAlpha(colors.muted, 0.5),
        },
      ]}
    >
      <Text style={[styles.explanationTitle, { color: colors.foreground }]}>
        {t("algebraicNotation.session.explanation")}
      </Text>
      <View style={styles.points}>
        {getQuestionExplanation(question, locale).map((point, index) => (
          <View key={index} style={styles.point}>
            <Text style={[styles.pointText, { color: colors.mutedForeground }]}>
              •
            </Text>
            <Text
              style={[
                styles.pointText,
                styles.pointBody,
                { color: colors.mutedForeground },
              ]}
            >
              {point}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // `rounded-md p-4`.
  explanation: {
    borderRadius: 6,
    padding: spacing.md,
  },
  // `text-sm font-medium mb-3`.
  explanationTitle: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    marginBottom: spacing.md - spacing.xs,
  },
  // `space-y-1`.
  points: {
    gap: spacing.xs,
  },
  point: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  pointText: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  pointBody: {
    flex: 1,
  },
});
