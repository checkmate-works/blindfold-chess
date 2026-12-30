/**
 * Edit Puzzle Position (パズル編集の局面, `/practice/puzzle/[id]/edit/position`)
 *
 * @description
 * Owner-only page that changes the position of a puzzle being edited.
 */
import { EditPuzzlePositionForm } from '../../../_components/EditPuzzlePositionForm';
import { createPuzzleEditPartPage } from '../../../_lib/create-puzzle-edit-part-page';

const { generateMetadata, Page } = createPuzzleEditPartPage('position', (positionId) => (
  <EditPuzzlePositionForm positionId={positionId} />
));

export { generateMetadata };
export default Page;
