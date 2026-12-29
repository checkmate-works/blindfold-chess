import { ProblemSuggestScreen } from "../../../features/problem-edit-requests/ProblemSuggestScreen";

/**
 * Suggest PositionMemory Patterns (ポジション記憶のパターンを提案する): the form that proposes
 * themes and chunks for another member's problem, the web's
 * `/practice/position-memory/[id]/suggestions/new`.
 *
 * @flow Pushed on the root stack from the problem's page (`./[id]`), with the
 * problem's `id` as a param (`?id=`). Pushes `./suggest-themes` and
 * `./suggest-chunks` to choose, and closes back onto the page once sent.
 */
export default function PositionMemorySuggestRoute() {
  return <ProblemSuggestScreen kind="memoryPosition" />;
}
