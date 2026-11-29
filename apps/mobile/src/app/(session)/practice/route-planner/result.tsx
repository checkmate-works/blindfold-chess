import { StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import {
  ROUTE_PLANNER_CHALLENGE_PIECES,
  type RoutePlannerChallengePiece,
} from "@blindfold-chess/features/route-planner";

import {
  PracticeResultScreen,
  PracticeStatsResultCard,
} from "../../../../components";
import { ChallengeRecordStatus } from "../../../../features/challenge/ChallengeRecordStatus";
import { PracticeArticlesSection } from "../../../../features/learn/RequiredKnowledgeSection";
import { ProblemList } from "../../../../features/route-planner/components";
import {
  parseRoutePlannerProblems,
  type RoutePlannerResultParams,
} from "../../../../features/route-planner/lib/result-params";
import { parsePracticeStatsParams } from "../../../../lib/practice-result-params";
import { parseEnumParam } from "../../../../lib/route-params";
import { spacing } from "../../../../theme";

const PIECES = Object.keys(
  ROUTE_PLANNER_CHALLENGE_PIECES,
) as RoutePlannerChallengePiece[];

/**
 * The challenge's result, as the web's: the shared stats, whether the run
 * was recorded, every problem with its route on a board, then the
 * movement article of the piece routed, as the setup shows it.
 */
export default function RoutePlannerResult() {
  const params = useLocalSearchParams<
    Partial<RoutePlannerResultParams> & {
      attemptId?: string;
      interrupted?: string;
      piece?: string;
    }
  >();
  // The challenge's own fallback, so the article is the piece it ran.
  const piece = parseEnumParam(params.piece, PIECES, "knight");
  const result = parsePracticeStatsParams(params);
  const problems = parseRoutePlannerProblems(params.problems);

  return (
    <PracticeResultScreen setupHref="/practice/route-planner">
      <View style={styles.stack}>
        <View>
          <PracticeStatsResultCard result={result} />
          <ChallengeRecordStatus
            attemptId={params.attemptId}
            interrupted={params.interrupted === "1"}
          />
        </View>
        <ProblemList problems={problems} />
        <PracticeArticlesSection
          menuType="route_planner"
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
