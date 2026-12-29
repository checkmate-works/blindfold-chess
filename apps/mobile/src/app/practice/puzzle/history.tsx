import { ProblemHistoryScreen } from "../../../features/problem-history/ProblemHistoryScreen";

/**
 * Puzzle Edit History (パズルの編集履歴): the recorded edits of one puzzle,
 * the web's `/practice/puzzle/[id]/history`.
 *
 * @flow Pushed on the root stack from the problem's page (`./[id]`), whose row
 * shows only when there are edits. The problem's `id` comes as a param
 * (`?id=`), as the problem's session takes it, rather than as a segment under
 * `[id]`. A static segment matches before `[id]`, so `history` is never read
 * as a problem's id.
 */
export default function PuzzleHistoryRoute() {
  return <ProblemHistoryScreen kind="puzzle" />;
}
