import { DraftsScreen } from "../../../features/position-compose/DraftsScreen";

/**
 * Puzzle Drafts (パズルの下書き): the puzzles the member has begun and not
 * published.
 *
 * @flow Opened from the sheet of the puzzle list's "+" (`./index`) and from
 * the member's published puzzles (`./mine`); also where the composer is left
 * to when it was opened from here.
 */
export default function PuzzleDraftsRoute() {
  return <DraftsScreen kind="puzzle" />;
}
