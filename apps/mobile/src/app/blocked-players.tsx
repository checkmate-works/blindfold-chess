import { Screen } from "../components";
import { BlockedPlayersScreen } from "../features/moderation";

/**
 * The blocked members list, pushed on the root stack from My Page. Its title
 * is given where the root stack registers the route; the header clears the
 * top inset and the list scrolls under the bottom one, as on Your Rankings.
 */
export default function BlockedPlayersRoute() {
  return (
    <Screen edges={[]}>
      <BlockedPlayersScreen />
    </Screen>
  );
}
