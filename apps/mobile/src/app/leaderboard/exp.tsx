import { useLocalSearchParams } from "expo-router";

import { Screen } from "../../components";
import { ExpLeaderboardScreen } from "../../features/leaderboard/ExpLeaderboardScreen";
import { RANK_PERIODS } from "../../features/records/records-api";

/**
 * The Exp ranking, pushed on the root stack from the leaderboards list:
 * `/leaderboard/exp?period=all-time|weekly|monthly`, opening on the list's
 * period as a board does. A missing or unknown period opens all time. The
 * header clears the top inset and the list scrolls under the bottom one.
 */
export default function ExpLeaderboardRoute() {
  const { period } = useLocalSearchParams<{ period?: string }>();
  return (
    <Screen edges={[]}>
      <ExpLeaderboardScreen
        initialPeriod={RANK_PERIODS.find((p) => p === period) ?? "all-time"}
      />
    </Screen>
  );
}
