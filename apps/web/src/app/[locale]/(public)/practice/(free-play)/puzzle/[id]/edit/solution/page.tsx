/**
 * Edit Puzzle Solution (パズル編集の正解手, `/practice/puzzle/[id]/edit/solution`)
 *
 * @description
 * Owner-only page that changes the solution moves and notes of a puzzle being edited.
 */
import { EditPuzzleSolutionForm } from '../../../_components/EditPuzzleSolutionForm';
import { createPuzzleEditPartPage } from '../../../_lib/create-puzzle-edit-part-page';

const { generateMetadata, Page } = createPuzzleEditPartPage('solution', (positionId) => (
  <EditPuzzleSolutionForm positionId={positionId} />
));

export { generateMetadata };
export default Page;
