import { getTranslations } from 'next-intl/server';

import { PracticeIcon } from '@blindfold-chess/icons';

import { getOptionalUser } from '@/lib/auth';

import { ListIcon, ListRow, ListSection } from '@/app/[locale]/_components/AppList';
import type { Locale } from '@/app/[locale]/_lib/types';

import { getUserRanks } from '../_actions/getUserRanks';
import { boardTitle } from '../_lib/board-title';
import {
  ALL_LEADERBOARD_ENTRIES,
  type LeaderboardEntry,
  type LeaderboardPeriod,
  type ModuleFilterValue,
  type UserRankInfo,
  buildDetailPath,
} from '../_lib/types';

type Props = {
  locale: Locale;
  period: LeaderboardPeriod;
  moduleFilter: ModuleFilterValue;
};

function entryKey(entry: LeaderboardEntry): string {
  return `${entry.module}:${entry.key}`;
}

/**
 * The boards of the leaderboard list, drawn as the mobile app's Your
 * Rankings list: one row per board with the practice's icon, the board's
 * name and the viewer's place on it in the period ("—" where they have
 * none, and for a signed-out viewer), each row opening the board.
 */
export async function LeaderboardTopContent({ locale, period, moduleFilter }: Props) {
  // Shares the leaderboard layout's Auth round-trip via React.cache.
  const [user, t] = await Promise.all([
    getOptionalUser(),
    getTranslations({ locale, namespace: 'leaderboard' }),
  ]);

  let userRanks: UserRankInfo[] = [];
  if (user) {
    userRanks = await getUserRanks(user.id, period);
  }

  const rankMap = new Map(userRanks.map((r) => [entryKey(r), r.rank]));

  const filteredEntries =
    moduleFilter === 'all'
      ? ALL_LEADERBOARD_ENTRIES
      : ALL_LEADERBOARD_ENTRIES.filter((entry) => entry.module === moduleFilter);

  return (
    <ListSection footer={t('listNote')}>
      {filteredEntries.map((entry) => {
        const rank = rankMap.get(entryKey(entry));
        return (
          <ListRow
            key={entryKey(entry)}
            href={`/${locale}${buildDetailPath(period, entry.module, entry.key)}`}
            leading={
              <ListIcon>
                <PracticeIcon name={entry.module} size={20} aria-hidden="true" />
              </ListIcon>
            }
            title={boardTitle(t, entry.module, entry.key)}
            value={rank === undefined ? t('noRank') : t('rankValue', { rank })}
          />
        );
      })}
    </ListSection>
  );
}

/** {@link LeaderboardTopContent}'s shape while it loads: `count` rows. */
export function LeaderboardListSkeleton({ count }: { count: number }) {
  return (
    <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex min-h-13 items-center gap-3 px-4 py-3.5">
          <div className="size-8 shrink-0 rounded-lg bg-muted" />
          <div className="h-4 w-40 rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}
