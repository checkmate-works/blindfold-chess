/**
 * Position Memory Detail (ポジション詳細, `/practice/position-memory/[id]`)
 *
 * @description
 * Shows one position-memory problem's description, provenance and tabbed related content, with start, edit and fork actions.
 */
import { getTranslations } from 'next-intl/server';

import { Button } from '@/app/_components';
import { Link } from '@/i18n/routing';
import { FaPlusCircle, FaPuzzlePiece } from 'react-icons/fa';

import { POSITION_MEMORY_DETAIL_NATIVE_AD_SLOT } from '@/lib/ads/registry';
import { getPositionWithProfileById } from '@/lib/positions/queries';

import { createPositionDetailPage } from '@/app/[locale]/(public)/practice/(free-play)/_lib/create-position-detail-page';
import { POSITION_MEMORY_ROUTE } from '@/app/[locale]/(public)/practice/(free-play)/_lib/create-position-route-pages';
import { Divider, SectionTitle } from '@/app/[locale]/_components';
import type { Locale } from '@/app/[locale]/_lib/types';

import { ASIDE_SECONDARY_BUTTON_CLASS } from '../../_components/PositionDetailLayout';
import { DeletePositionButton } from '../_components/DeletePositionButton';
import { PositionStartForm } from '../_components/single-position/PositionStartForm';
import { loadMorePositionMemoryComments } from './_actions/loadMorePositionMemoryComments';
import { NewPostForm } from './_components/NewPostForm';
import { positionMemoryCommentThread } from './_lib/comment-thread';

export const dynamic = 'force-dynamic';

/**
 * Memorizing is the primary action here, so it leads; the "or" divider then
 * frames "new game from here" as the alternative way to reuse the position —
 * the same primary / "or" / alternatives shape the puzzle detail page and the
 * challenge modules use.
 */
async function PositionMemoryPlaySection({
  positionId,
  fen,
  locale,
}: {
  positionId: string;
  fen: string;
  locale: Locale;
}) {
  const t = await getTranslations({ locale, namespace: 'practice.positionMemory' });
  const tPlay = await getTranslations({ locale, namespace: 'play' });
  const tPractice = await getTranslations({ locale, namespace: 'practice' });

  return (
    <>
      <SectionTitle>{t('detail.solveSection')}</SectionTitle>

      <PositionStartForm
        sessionPath={`/practice/position-memory/${positionId}/session`}
        locale={locale}
      />

      <div className="my-6 mx-auto flex w-4/5 items-center gap-4">
        <Divider className="flex-1" />
        <span className="text-sm text-muted-foreground">{tPractice('orDivider')}</span>
        <Divider className="flex-1" />
      </div>

      <div className="flex flex-col gap-3">
        <Link href={`/games/new/position?fen=${encodeURIComponent(fen)}`}>
          <Button
            asChild
            variant="secondary"
            size="lg"
            className={ASIDE_SECONDARY_BUTTON_CLASS}
            icon={<FaPlusCircle />}
            fullWidth
          >
            {tPlay('newGameFromHere')}
          </Button>
        </Link>
      </div>
    </>
  );
}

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
    <PositionMemoryPlaySection positionId={position.id} fen={position.fen} locale={locale} />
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
