/**
 * New Puzzle (パズルを作成, `/practice/puzzle/new`)
 *
 * @description
 * First step of puzzle creation: the position form, optionally seeded from a fork, a `?fen=` query and a `?solution=` continuation,
 * or reopening the member's saved draft with `?draft=<id>`.
 */
import { executeMove } from '@blindfold-chess/features/chess-core';

import { loadPuzzleForkSeed } from '@/lib/positions/fork';

import {
  PUZZLE_ROUTE,
  createPositionCreatePage,
} from '@/app/[locale]/(public)/practice/(free-play)/_lib/create-position-route-pages';

import { CreatePuzzlePositionForm } from '../_components/CreatePuzzlePositionForm';

const { generateMetadata, Page } = createPositionCreatePage(PUZZLE_ROUTE, {
  listTitleKey: 'title',
  formSectionClassName: 'space-y-6',
  loadForkSeed: loadPuzzleForkSeed,
  // The board is seeded from `?fen=` (e.g. "create a puzzle from this game
  // position"). An optional `?solution=` SAN move (the game's continuation)
  // seeds the first solution move, but only when it is legal from the seeded
  // position — otherwise the position is seeded alone. A saved draft
  // (`?draft=`) carries its own solution, so `?solution=` is ignored with it.
  renderForm: ({
    user,
    displayName,
    availableTags,
    forkSeed,
    injectedFen,
    injectedChunkIds,
    searchParams,
    draftSeed,
  }) => {
    const solutionParam = searchParams.solution;
    const continuation =
      !draftSeed && injectedFen && typeof solutionParam === 'string'
        ? executeMove(injectedFen, solutionParam)
        : null;
    const injectedSolution = continuation ? [continuation.moveResult.san] : undefined;

    return (
      <CreatePuzzlePositionForm
        displayName={displayName}
        disableUnsavedGuard={!user}
        availableThemes={availableTags.themes}
        availableChunks={availableTags.chunks}
        forkSeed={forkSeed}
        injectedFen={injectedFen}
        injectedSolution={injectedSolution}
        injectedChunkIds={injectedChunkIds}
        draftSeed={draftSeed}
      />
    );
  },
});

export { generateMetadata };
export default Page;
