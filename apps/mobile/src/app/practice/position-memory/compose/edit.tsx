import { EditProblemScreen } from "../../../../features/position-compose/EditProblemScreen";

/**
 * Edit Position-Memory Problem (ポジションの記憶の編集): a published problem of
 * the member's own.
 */
export default function EditPositionMemoryRoute() {
  return <EditProblemScreen kind="memory" />;
}
