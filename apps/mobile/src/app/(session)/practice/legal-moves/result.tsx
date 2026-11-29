import { StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { LEGAL_MOVES_PIECE_SELECTIONS } from "@blindfold-chess/features/legal-moves";

import {
  PracticeResultScreen,
  PracticeStatsResultCard,
} from "../../../../components";
import { ChallengeRecordStatus } from "../../../../features/challenge/ChallengeRecordStatus";
import { PracticeArticlesSection } from "../../../../features/learn/RequiredKnowledgeSection";
import { parsePracticeStatsParams } from "../../../../lib/practice-result-params";
import type { PracticeStatsParams } from "../../../../lib/practice-result-params";
import { parseEnumParam } from "../../../../lib/route-params";
import { spacing } from "../../../../theme";

/**
 * The challenge's result: the shared stats, whether the run was recorded,
 * then the movement articles of the piece drilled, as the setup lists them.
 */
export default function LegalMovesResult() {
  const params = useLocalSearchParams<
    PracticeStatsParams & {
      attemptId?: string;
      interrupted?: string;
      piece?: string;
    }
  >();
  const result = parsePracticeStatsParams(params);
  // The challenge's own fallback, so the articles are the pieces it ran.
  const piece = parseEnumParam(
    params.piece,
    LEGAL_MOVES_PIECE_SELECTIONS,
    "random",
  );

  return (
    <PracticeResultScreen setupHref="/practice/legal-moves">
      <View style={styles.stack}>
        <View>
          <PracticeStatsResultCard result={result} />
          <ChallengeRecordStatus
            attemptId={params.attemptId}
            interrupted={params.interrupted === "1"}
          />
        </View>
        <PracticeArticlesSection
          menuType="legal_moves"
          variant={piece}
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
