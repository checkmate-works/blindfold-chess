import { StyleSheet, View } from "react-native";

import { spacing } from "../../../theme";
import type { FenResult } from "../lib/route-params";
import { ProblemResultList } from "./ProblemResultList";
import { RecreationScoreCard } from "./RecreationResult";

/**
 * A finished FEN run, as the web's `PracticeComplete` lays it out: the
 * accuracy over every submitted problem with the recreation progress summed
 * over them, then the per-problem list. The web's heading is a
 * `SectionTitle` with a rule under it; here the score sits in the bordered
 * panel the other result screens open on ({@link RecreationScoreCard}).
 */
export function SessionResult({ result }: { result: FenResult }) {
  return (
    <View style={styles.stack}>
      <RecreationScoreCard
        accuracy={result.accuracy}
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
});
