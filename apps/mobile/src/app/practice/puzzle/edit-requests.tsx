import { ProblemEditRequestsScreen } from "../../../features/problem-edit-requests/ProblemEditRequestsScreen";

/**
 * Puzzle Pattern Suggestions (パズルのパターンの提案): the pending suggestions
 * on one problem, the web's `/practice/puzzle/[id]/suggestions`.
 *
 * @flow Pushed on the root stack from the problem's page (`./[id]`) or from a
 * notification. The problem's `id` comes as a param (`?id=`), as its edit
 * history takes it: a static segment matches before `[id]`.
 */
export default function PuzzleEditRequestsRoute() {
  return <ProblemEditRequestsScreen kind="puzzle" />;
}
