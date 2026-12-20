import { getTranslations } from 'next-intl/server';

import { HiSparkles } from 'react-icons/hi2';

import { getOptionalUser } from '@/lib/auth';
import { captureError } from '@/lib/sentry/capture-error';

import { ListIcon, ListRow, ListSection } from '@/app/[locale]/_components/AppList';
import type { Locale } from '@/app/[locale]/_lib/types';

import type { LeaderboardPeriod } from '../_lib/types';
import { getOwnExpRank } from '../exp/_lib/own-exp-rank';

type Props = {
  locale: Locale;
  period: LeaderboardPeriod;
};

/**
 * The leaderboard list's way into the Exp ranking: a section of one row, as
 * the mobile app's list has it, between the period chips and the practice
 * filter (it belongs to no practice). The row opens
 * `/leaderboard/exp/[period]` for the period chosen, with the viewer's
 * place in it ("—" when they have none, and for a signed-out viewer).
 *
 * The place is extra: a failed read is reported and the row shows "—", so
 * the way in stays.
 */
export async function ExpLeaderboardListRow({ locale, period }: Props) {
  const [user, t, tExp] = await Promise.all([
    getOptionalUser(),
    getTranslations({ locale, namespace: 'leaderboard' }),
    getTranslations({ locale, namespace: 'expLeaderboard' }),
  ]);

  let rank: number | null = null;
  if (user) {
    try {
      rank = await getOwnExpRank(user.id, period);
    } catch (error) {
      captureError(error, '[ExpLeaderboardListRow] own Exp rank');
    }
  }

  return (
    <ListSection>
      <ListRow
        href={`/${locale}/leaderboard/exp/${period}`}
        leading={
          <ListIcon>
            <HiSparkles className="size-5" aria-hidden="true" />
          </ListIcon>
        }
        title={tExp('title')}
        value={rank === null ? t('noRank') : t('rankValue', { rank })}
      />
    </ListSection>
  );
}
