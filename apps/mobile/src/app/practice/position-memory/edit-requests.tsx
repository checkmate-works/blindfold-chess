import { ProblemEditRequestsScreen } from "../../../features/problem-edit-requests/ProblemEditRequestsScreen";

/**
 * PositionMemory Pattern Suggestions (ポジション記憶のパターンの提案): the pending suggestions
 * on one problem, the web's `/practice/position-memory/[id]/suggestions`.
 *
 * @flow Pushed on the root stack from the problem's page (`./[id]`) or from a
 * notification. The problem's `id` comes as a param (`?id=`), as its edit
 * history takes it: a static segment matches before `[id]`.
 */
export default function PositionMemoryEditRequestsRoute() {
  return <ProblemEditRequestsScreen kind="memoryPosition" />;
}
