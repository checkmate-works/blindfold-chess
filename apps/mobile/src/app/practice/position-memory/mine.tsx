import { Screen } from "../../../components";
import { OwnProblemsList } from "../../../features/own-problems/OwnProblemsList";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";

/**
 * My Positions (公開したポジション): the position-memory problems the viewer
 * has published.
 *
 * @flow Opened from My Page's "Published" section; a row opens its page
 * (`./[id]`), and the rows above them the composer and the drafts. The
 * composer is left back to here, hence the snackbar.
 */
export default function OwnMemoryPositionsRoute() {
  return (
    <Screen edges={[]} wide>
      <OwnProblemsList kind="memoryPosition" />
      <ScreenNoticeSnackbar />
    </Screen>
  );
}
