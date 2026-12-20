import type { ReactNode } from 'react';

import { leaderboardRowClassName } from '../_lib/leaderboard-row-style';
import type { LeaderboardRow } from '../_lib/types';
import { LeaderboardRowCells } from './LeaderboardRowCells';

type Props = {
  row: LeaderboardRow;
  isCurrentUser: boolean;
  locale: string;
  /** A last cell after the score: the "⋯" of `PlayerActionsCell` for a signed-in viewer. */
  actionsCell?: ReactNode;
};

export function LeaderboardTableRow({ row, isCurrentUser, locale, actionsCell }: Props) {
  return (
    <tr className={leaderboardRowClassName({ rank: row.rank, isCurrentUser })}>
      <LeaderboardRowCells row={row} locale={locale} />
      {actionsCell}
    </tr>
  );
}
