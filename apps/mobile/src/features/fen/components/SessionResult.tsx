import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { fontSize, fontWeight, spacing, useTheme } from "../../../theme";
import type { FenResult } from "../lib/route-params";
import { ProblemResultList } from "./ProblemResultList";
import { RecreationProgress, accuracyHeading } from "./RecreationResult";

/**
 * A finished FEN run, as the web's `PracticeComplete` lays it out:
 * "Accuracy: x% (a/b)" over every submitted problem, the recreation progress
 * summed over them, then the per-problem list. The web's heading is a
 * `SectionTitle` with a rule under it; here it is the screen's large
 * heading, without the rule, as the other result screens'.
 */
export function SessionResult({ result }: { result: FenResult }) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <View style={styles.stack}>
      <Text
        style={[styles.heading, { color: colors.foreground }]}
        testID="result-score"
      >
        {accuracyHeading(
          t,
          result.accuracy,
          result.correct,
          result.totalPieces,
        )}
      </Text>
      <RecreationProgress
        counts={{
          correctPieces: result.correct,
          incorrectPieces: result.incorrect,
          missingPieces: result.missing,
          extraPieces: result.extra,
          totalPieces: result.totalPieces,
        }}
      />
      <ProblemResultList results={result.results} />
    </View>
  );
}

const styles = StyleSheet.create({
  // The web's `mb-6` between the blocks.
  stack: {
    gap: spacing.lg,
  },
  // `text-2xl font-bold`.
  heading: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
  },
});
