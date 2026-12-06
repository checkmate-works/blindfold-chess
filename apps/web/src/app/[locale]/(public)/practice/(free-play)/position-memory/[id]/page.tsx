/**
 * Position Memory Detail (ポジション詳細, `/practice/position-memory/[id]`)
 *
 * @description
 * Shows one position-memory problem's description, provenance and tabbed related content, with start, edit and fork actions.
 */
import { FaPuzzlePiece } from 'react-icons/fa';

import { POSITION_MEMORY_DETAIL_NATIVE_AD_SLOT } from '@/lib/ads/registry';
import { getPositionWithProfileById } from '@/lib/positions/queries';

import { createPositionDetailPage } from '@/app/[locale]/(public)/practice/(free-play)/_lib/create-position-detail-page';
import { POSITION_MEMORY_ROUTE } from '@/app/[locale]/(public)/practice/(free-play)/_lib/create-position-route-pages';

import { DeletePositionButton } from '../_components/DeletePositionButton';
import { PositionMemoryPlaySection } from '../_components/PositionMemoryPlaySection';
import { loadMorePositionMemoryComments } from './_actions/loadMorePositionMemoryComments';
import { NewPostForm } from './_components/NewPostForm';
import { positionMemoryCommentThread } from './_lib/comment-thread';

export const dynamic = 'force-dynamic';

const { generateMetadata, Page } = createPositionDetailPage(POSITION_MEMORY_ROUTE, {
  loadRow: (id) => getPositionWithProfileById({ id, type: 'memory' }),
  nativeAdSlot: POSITION_MEMORY_DETAIL_NATIVE_AD_SLOT,
  showSideToMove: false,
  // Unreachable here: a position-memory entry's forkedFromId can only point
  // at another position-memory row (POSITION_FORK_SOURCE_TYPES is memory-only
  // in @/lib/positions/fork), so forkParent.type never differs from this
  // page's own kind. Required by the shared prop type; reuse the same strings
  // since ForkProvenanceNote never selects them on this page.
  crossTypeLabels: (t) => ({
    crossTypeFrom: t('detail.forkedFrom'),
    crossTypeFromDeleted: t('detail.forkedFromDeleted'),
  }),
  extraForkMenuItems: ({ position, locale, t }) => [
    {
      key: 'createPuzzle',
      label: t('detail.createPuzzleFromHere'),
      href: `/${locale}/practice/puzzle/new?from=${position.id}`,
      icon: <FaPuzzlePiece className="h-4 w-4" aria-hidden />,
    },
  ],
  renderDeleteButton: ({ positionId, locale }) => (
    <DeletePositionButton positionId={positionId} locale={locale} />
  ),
  renderPlay: ({ position, locale }) => (
    <PositionMemoryPlaySection
      sessionPath={`/practice/position-memory/${position.id}/session`}
      fen={position.fen}
      locale={locale}
    />
  ),
  // No side-to-move dot in the grid — nothing else on this page names a side
  // to move, and the task is to rebuild the board, not to find a move.
  nextPositionsLabels: (t) => ({ sectionTitle: t('detail.otherProblems') }),
  authorList: {
    pathSegment: 'position-memory',
    label: (t) => t('detail.viewOtherPositions'),
  },
  comments: ({ positionId, locale, sortBy }) => ({
    sortTranslationKey: 'topics.positionMemory.sort',
    commentsNamespace: 'topics.positionMemory',
    loadMoreAction: loadMorePositionMemoryComments.bind(null, positionId, locale, sortBy),
    thread: positionMemoryCommentThread(locale, positionId),
    newPostForm: <NewPostForm locale={locale} positionId={positionId} />,
  }),
});

export { generateMetadata };
export default Page;
