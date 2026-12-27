/**
 * Puzzle Detail (パズル詳細, `/practice/puzzle/[id]`)
 *
 * @description
 * Shows one puzzle's description, provenance and tabbed related content, with solve, edit and fork actions.
 */
import { getTranslations } from 'next-intl/server';

import { Button } from '@/app/_components';
import { encodeFenToBase64Url } from '@blindfold-chess/features/chess-core/fen';
import { FaBrain, FaPlay, FaPlusCircle } from 'react-icons/fa';

import { positionGameHref } from '@/lib/games/position-game-href';

import { createPositionDetailPage } from '@/app/[locale]/(public)/practice/(free-play)/_lib/create-position-detail-page';
import { PUZZLE_ROUTE } from '@/app/[locale]/(public)/practice/(free-play)/_lib/create-position-route-pages';
import { Divider } from '@/app/[locale]/_components';
import { HoverPrefetchIntlLink } from '@/app/[locale]/_components/HoverPrefetchIntlLink';
import type { Locale } from '@/app/[locale]/_lib/types';

import { ASIDE_SECONDARY_BUTTON_CLASS } from '../../_components/PositionDetailLayout';
import { DeletePuzzleButton } from '../_components/DeletePuzzleButton';
import { loadPuzzleWithSolutions } from '../_lib/load-puzzle';
import { loadMorePuzzleComments } from './_actions/loadMorePuzzleComments';
import { NewPostForm } from './_components/NewPostForm';
import { puzzleCommentThread } from './_lib/comment-thread';

export const dynamic = 'force-dynamic';

/**
 * Puzzle-solving is the primary action, so it leads and sits high enough to
 * land in the first view. The "or" divider then frames the two alternative
 * ways to reuse this position — the same primary / "or" / alternatives shape
 * the challenge modules use for challenge-vs-training (see
 * PracticeSetupActions).
 */
async function PuzzlePlaySection({
  positionId,
  fen,
  locale,
}: {
  positionId: string;
  fen: string;
  locale: Locale;
}) {
  const t = await getTranslations({ locale, namespace: 'practice.puzzle' });
  const tPlay = await getTranslations({ locale, namespace: 'play' });
  const tPractice = await getTranslations({ locale, namespace: 'practice' });

  return (
    <div className="pt-2">
      <HoverPrefetchIntlLink href={`/practice/puzzle/${positionId}/session`}>
        <Button asChild variant="primary" size="lg" icon={<FaPlay />} fullWidth>
          {t('detail.startSolving')}
        </Button>
      </HoverPrefetchIntlLink>

      <div className="my-6 mx-auto flex w-4/5 items-center gap-4">
        <Divider className="flex-1" />
        <span className="text-sm text-muted-foreground">{tPractice('orDivider')}</span>
        <Divider className="flex-1" />
      </div>

      <div className="flex flex-col gap-3">
        <HoverPrefetchIntlLink
          href={`/practice/position-memory/custom/${encodeFenToBase64Url(fen)}`}
        >
          <Button
            asChild
            variant="secondary"
            size="lg"
            className={ASIDE_SECONDARY_BUTTON_CLASS}
            icon={<FaBrain />}
            fullWidth
          >
            {t('detail.memorizeOnly')}
          </Button>
        </HoverPrefetchIntlLink>
        <HoverPrefetchIntlLink href={positionGameHref(fen)}>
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
        </HoverPrefetchIntlLink>
      </div>
    </div>
  );
}

const { generateMetadata, Page } = createPositionDetailPage(PUZZLE_ROUTE, {
  loadRow: loadPuzzleWithSolutions,
  showSideToMove: true,
  crossTypeLabels: (t) => ({
    crossTypeFrom: t('detail.createdFromPositionMemory'),
    crossTypeFromDeleted: t('detail.createdFromDeletedPositionMemory'),
  }),
  renderDeleteButton: ({ positionId, locale }) => (
    <DeletePuzzleButton puzzleId={positionId} locale={locale} />
  ),
  renderPlay: ({ position, locale }) => (
    <PuzzlePlaySection positionId={position.id} fen={position.fen} locale={locale} />
  ),
  // The heading differs from the result screen's ("Next puzzles") because
  // this reader has not solved anything yet.
  nextPositionsLabels: (t) => ({
    sectionTitle: t('detail.otherPuzzles'),
    whiteToMove: t('detail.whiteToMove'),
    blackToMove: t('detail.blackToMove'),
  }),
  authorList: {
    pathSegment: 'puzzles',
    label: (t) => t('detail.viewOtherPuzzles'),
  },
  comments: ({ positionId, locale, sortBy }) => ({
    sortTranslationKey: 'topics.positionPuzzle.sort',
    commentsNamespace: 'topics.positionPuzzle',
    loadMoreAction: loadMorePuzzleComments.bind(null, positionId, locale, sortBy),
    thread: puzzleCommentThread(locale, positionId),
    newPostForm: <NewPostForm locale={locale} positionId={positionId} />,
  }),
});

export { generateMetadata };
export default Page;
