'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { formatTime } from '@blindfold-chess/features/common';

import type { LeaderboardRow } from '../_lib/types';
import { PlayerCell } from './PlayerCell';
import { RankBadge } from './RankBadge';
import { ScoreCell } from './ScoreCell';

type Props = {
  row: LeaderboardRow;
  locale: string;
};

/**
 * One score leaderboard row's cells, laid out as the mobile app's row: the
 * rank (a medal on the podium), the player with "3 wrong · 1:15" under the
 * name, and the score.
 */
export function LeaderboardRowCells({ row, locale }: Props) {
  const t = useTranslations('leaderboard');
  const details = `${t('incorrect', { count: row.incorrectAnswers })} · ${formatTime(
    Math.round(row.timeTaken)
  )}`;

  return (
    <>
      <td className="py-3 px-3 text-center w-16">
        <RankBadge rank={row.rank} />
      </td>
      <td className="py-3 px-3">
        <PlayerCell row={row} locale={locale} details={details} />
      </td>
      <ScoreCell row={row} />
    </>
  );
}
