import { StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";

import { PracticeResultScreen } from "../../../../components";
import { ProblemRecreationSections } from "../../../../features/fen/components";
import { PracticeArticlesSection } from "../../../../features/learn/RequiredKnowledgeSection";
import {
  parseFenResultParams,
  type FenResultParams,
} from "../../../../features/fen/lib/route-params";
import { spacing } from "../../../../theme";

/**
 * The FEN drill's result. A run is one problem (see the session), so the
 * result is laid out as position memory's: the accuracy, the recreation
 * progress, then the answer and the player's board, each with its FEN to
 * copy and analyse on Lichess (the player's only when it is a legal
 * position), and the FEN article the web offers under "Related Learning".
 */
export default function FenResult() {
  const params = useLocalSearchParams<FenResultParams>();
  const entry = parseFenResultParams(params).results[0];

  return (
    <PracticeResultScreen setupHref="/practice/fen">
      <View style={styles.stack}>
        {entry && (
          <ProblemRecreationSections
            accuracy={entry.accuracy}
            counts={entry.skipped ? null : entry}
            originalFen={entry.fen}
            recreatedFen={entry.recreatedFen}
            flipped={entry.isBlackToMove}
          />
        )}
        <PracticeArticlesSection menuType="fen" placement="result" />
      </View>
    </PracticeResultScreen>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: spacing.lg,
  },
});
