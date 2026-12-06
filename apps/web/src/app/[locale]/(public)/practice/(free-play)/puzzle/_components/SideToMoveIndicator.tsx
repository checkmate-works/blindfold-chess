'use client';

import { SideMark } from '@/app/_components/ToneIcons';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import type { SideToMove } from '../../_lib/board-editor-constants';

/**
 * The "White to move" / "Black to move" line, led by the side's disc, shown
 * above the board on both authoring steps (position: the edited position's
 * turn; solution: the side to play at the current point of the entered line).
 */
export function SideToMoveIndicator({ turn }: { turn: SideToMove }) {
  const t = useTranslations('practice.puzzle.create');

  return (
    <>
      <SideMark side={turn} className="mr-1.5 inline align-[-2px]" />
      {turn === 'w' ? t('whiteToMove') : t('blackToMove')}
    </>
  );
}
