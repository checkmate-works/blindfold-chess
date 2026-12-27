'use client';

import { PieceSelector } from '@/app/_components';
import type { PieceSelection } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import type { BoardOrientation } from '@blindfold-chess/types';

import type { ChallengeMenuType } from '@/lib/db/practice-menu-types';

import { BoardOrientationSelector } from '@/app/[locale]/(public)/practice/(challenge)/_components/BoardOrientationSelector';

import { ORIENTATION_FILTER_MENUS, PIECE_FILTER_MENUS } from '../_lib/keyed-menus';

type Props = {
  menu: ChallengeMenuType;
  orientation: BoardOrientation;
  onOrientationChange: (orientation: BoardOrientation) => void;
  piece: PieceSelection;
  onPieceSelect: (piece: PieceSelection) => void;
};

/**
 * The second filter of a challenge whose records are kept per key: the board
 * orientation or the piece it was played with. Nothing for a challenge
 * without keys.
 */
export function ChallengeKeyFilters({
  menu,
  orientation,
  onOrientationChange,
  piece,
  onPieceSelect,
}: Props) {
  const t = useTranslations('Mypage');

  return (
    <>
      {ORIENTATION_FILTER_MENUS.has(menu) && (
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
          <label className="text-sm font-medium text-muted-foreground whitespace-nowrap">
            {t('filters.boardOrientation')}
          </label>
          <BoardOrientationSelector
            value={orientation}
            onChange={onOrientationChange}
            labels={{
              title: t('filters.boardOrientation'),
              white: t('filters.white'),
              black: t('filters.black'),
              random: t('filters.random'),
            }}
            size="compact"
            hideLabel
            hideOptionLabels
          />
        </div>
      )}

      {PIECE_FILTER_MENUS.has(menu) && (
        <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
          <label className="text-sm font-medium text-muted-foreground whitespace-nowrap">
            {t('filters.selectedPiece')}
          </label>
          <PieceSelector
            selected={piece}
            onSelect={onPieceSelect}
            // Mypage.filters.pieces.<PieceSelection>: Mypage.filters.pieces.k, Mypage.filters.pieces.q, Mypage.filters.pieces.r, Mypage.filters.pieces.b, Mypage.filters.pieces.n, Mypage.filters.pieces.random
            getLabel={(s) => t(`filters.pieces.${s}`)}
          />
        </div>
      )}
    </>
  );
}
