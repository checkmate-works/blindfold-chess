/**
 * Puzzle — Problem List (パズル, `/practice/puzzle`)
 *
 * @description
 * Under the section title, the Daily Puzzle's card (the one atop the mobile
 * app's puzzle list), and then a paginated list of user-submitted puzzle positions.
 * Each card shows a board thumbnail, title, description excerpt,
 * and author information.
 *
 * @flow
 * 1. Browse the list of available puzzles
 * 2. Click a card to navigate to the puzzle detail page (not yet implemented)
 * 3. On the detail page, attempt to find the best move(s)
 *
 * A help tour (the `?` next to the page title) introduces the module: the
 * first step explains what a puzzle is; the second points at the Create Puzzle
 * CTA and is shown only to signed-in users.
 *
 * The create button leads to the empty form; a member with drafts of this
 * kind is first offered to go on with one (`CreateProblemEntry`).
 *
 * The page body is shared with the position-memory list via
 * `createPositionListPage` — see that factory for the rendering logic.
 */
import { DailyPuzzleCard } from '@/app/_components/DailyPuzzleCard';

import { createPositionListPage } from '../_lib/create-position-list-page';

export const dynamic = 'force-dynamic';

const { generateMetadata, Page } = createPositionListPage({
  slug: 'puzzle',
  namespace: 'practice.puzzle',
  positionType: 'puzzle',
  replyMetaType: 'position_puzzle',
  sortTranslationKey: 'topics.positionPuzzle.sort',
  renderLead: (locale) => <DailyPuzzleCard locale={locale} variant="compact" />,
});

export { generateMetadata };
export default Page;
