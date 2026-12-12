import { useLocalSearchParams } from "expo-router";

import { Screen } from "../../../components";
import { LeaderboardScreen } from "../../../features/leaderboard/LeaderboardScreen";
import { parseLeaderboardRoute } from "../../../features/leaderboard/leaderboard-route";

/**
 * A challenge leaderboard, pushed on the root stack:
 * `/leaderboard/<registry module>/<key>?period=all-time|weekly|monthly`.
 * The params are checked before anything is asked of the server; a link
 * naming a board the app does not know draws as one that failed to load.
 * The screen sets its own title (the board's name); the header clears the
 * top inset and the list scrolls under the bottom one.
 */
export default function LeaderboardRoute() {
  const params = useLocalSearchParams<{
    module: string;
    key: string;
    period?: string;
  }>();
  return (
    <Screen edges={[]}>
      <LeaderboardScreen route={parseLeaderboardRoute(params)} />
    </Screen>
  );
}
