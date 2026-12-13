/**
 * New Position Memory Problem (問題を作成, `/practice/position-memory/new`)
 *
 * @description
 * Form for creating a position-memory problem, optionally seeded from a fork or a `?fen=` query,
 * or reopening the member's saved draft with `?draft=<id>`.
 */
import { loadPositionForkSeed } from '@/lib/positions/fork';

import {
  POSITION_MEMORY_ROUTE,
  createPositionCreatePage,
} from '@/app/[locale]/(public)/practice/(free-play)/_lib/create-position-route-pages';

import { CreatePositionForm } from '../_components/CreatePositionForm';

const { generateMetadata, Page } = createPositionCreatePage(POSITION_MEMORY_ROUTE, {
  loadForkSeed: loadPositionForkSeed,
  renderForm: ({
    user,
    displayName,
    availableTags,
    forkSeed,
    injectedFen,
    injectedChunkIds,
    draftSeed,
  }) => (
    <CreatePositionForm
      displayName={displayName}
      disableUnsavedGuard={!user}
      availableThemes={availableTags.themes}
      availableChunks={availableTags.chunks}
      forkSeed={forkSeed}
      injectedFen={injectedFen}
      injectedChunkIds={injectedChunkIds}
      draftSeed={draftSeed}
    />
  ),
});

export { generateMetadata };
export default Page;
