import type { MobileLeaderboardRanksResponse } from '@blindfold-chess/features/mobile-api';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';

import { getUserRanks } from '@/app/[locale]/(public)/leaderboard/_actions/getUserRanks';
import {
  ALL_LEADERBOARD_ENTRIES,
  VALID_PERIODS,
} from '@/app/[locale]/(public)/leaderboard/_lib/types';
import { getOwnExpRank } from '@/app/[locale]/(public)/leaderboard/exp/_lib/own-exp-rank';

/**
 * The signed-in user's own rank on each challenge leaderboard for
 * `?period=all-time|weekly|monthly` (default all-time), and `boards`, every
 * board in display order, so the app can list the boards the user has no
 * place on without keeping its own copy of the key table. This route returns
 * only the user's own rows; other members' rows are read one board at a time
 * from `GET /leaderboard/entries`.
 *
 * `expRank` is the user's own place in the Exp ranking for the same period,
 * for the list's Exp row.
 *
 * `boards` and then `expRank` were added after `ranks`; an older app ignores
 * them, so no minimum app version is needed for either.
 */
export async function GET(request: Request) {
  return withMobileErrors('leaderboard/ranks', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    const requested = new URL(request.url).searchParams.get('period');
    const period = VALID_PERIODS.find((p) => p === requested) ?? 'all-time';
    const [ranks, expRank] = await Promise.all([
      getUserRanks(auth.user.id, period),
      getOwnExpRank(auth.user.id, period),
    ]);
    const body: MobileLeaderboardRanksResponse = {
      period,
      ranks,
      boards: ALL_LEADERBOARD_ENTRIES,
      expRank,
    };
    return mobileJson(body);
  });
}

export const OPTIONS = mobilePreflight;
