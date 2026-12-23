import { Screen } from "../../../components";
import { OwnProblemsList } from "../../../features/own-problems/OwnProblemsList";

/**
 * My Puzzles (公開したパズル): the puzzles the viewer has published.
 *
 * @flow Opened from My Page's "Published" section; a row opens its page (`./[id]`).
 */
export default function OwnPuzzlesRoute() {
  return (
    <Screen edges={[]} wide>
      <OwnProblemsList kind="puzzle" />
    </Screen>
  );
}
