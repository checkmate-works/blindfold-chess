import { Screen } from "../../../components";
import { OwnProblemsList } from "../../../features/own-problems/OwnProblemsList";

/**
 * My Positions (公開したポジション): the position-memory problems the viewer
 * has published.
 *
 * @flow Opened from My Page's "Published" section; a row opens its page (`./[id]`).
 */
export default function OwnMemoryPositionsRoute() {
  return (
    <Screen edges={[]} wide>
      <OwnProblemsList kind="memoryPosition" />
    </Screen>
  );
}
