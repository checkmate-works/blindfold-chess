'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { FiMoreHorizontal } from 'react-icons/fi';

import { resolveAuthorName } from '@/lib/users/display-name';

import type { LeaderboardRow } from '../_lib/types';
import type { ActionsPlayer } from './PlayerActionsDialog';

type Props = {
  row: LeaderboardRow;
  isCurrentUser: boolean;
  onOpen: (player: ActionsPlayer) => void;
};

/**
 * The last `<td>` of a leaderboard row for a signed-in viewer: a "⋯" button
 * that opens `PlayerActionsDialog` (report or block) for the row's member.
 *
 * The button is visible on the row, as the app's is, rather than hidden in
 * a hover or a menu, so a member finds it without looking for it. Only a
 * row that names someone has one: the viewer's own row and an anonymous
 * row (a private profile, sent without a username) name no one to report
 * or block. Their cell stays, empty, so the scores line up down the board.
 */
export function PlayerActionsCell({ row, isCurrentUser, onOpen }: Props) {
  const t = useTranslations('leaderboard.playerActions');
  const tCommon = useTranslations('Common');
  const named = !isCurrentUser && row.username !== null;
  const name = resolveAuthorName(row, { fallback: tCommon('anonymousUser') });

  return (
    <td className="py-3 pr-2 w-12 text-right">
      {named && (
        <button
          type="button"
          onClick={() => onOpen({ userId: row.userId, name })}
          aria-label={t('open', { name })}
          data-testid={`leaderboard-actions-${row.userId}`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <FiMoreHorizontal className="h-5 w-5" aria-hidden />
        </button>
      )}
    </td>
  );
}
