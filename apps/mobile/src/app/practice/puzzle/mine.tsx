import { Screen } from "../../../components";
import { OwnProblemsList } from "../../../features/own-problems/OwnProblemsList";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";

/**
 * My Puzzles (公開したパズル): the puzzles the viewer has published.
 *
 * @flow Opened from My Page's "Published" section and the puzzle list
 * (`./index`); a row opens its page (`./[id]`), and the rows above them the
 * composer and the drafts. The composer is left back to here, hence the
 * snackbar.
 */
export default function OwnPuzzlesRoute() {
  return (
    <Screen edges={[]} wide>
      <OwnProblemsList kind="puzzle" />
      <ScreenNoticeSnackbar />
    </Screen>
  );
}
