import { userHasProfile } from '@/lib/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { loadMobileExpLeaderboardPage } from '@/lib/mobile-api/exp-leaderboard';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';

import { isValidPage, isValidPeriod } from '@/app/[locale]/(public)/leaderboard/_lib/validators';

export const dynamic = 'force-dynamic';

/**
 * One page of the Exp ranking for the signed-in member
 * (`MobileExpLeaderboardPageResponse`):
 * `?period=all-time|weekly|monthly&page=<1..>`, `period` defaulting to
 * `all-time` and `page` to 1.
 *
 * Open, like the challenge boards (`../entries`), only to a registered
 * member who is not suspended: signed out is 401, suspended 403 `banned`,
 * unregistered 403 `profileRequired`. The rows show other members, and only
 * a registered member can report or block one of them. Members in a block
 * relationship with the viewer are left out of `entries`; what a row may
 * say of another member is decided in `toMobileExpLeaderboardEntry`.
 *
 * - 400 `invalidInput` — an unknown period, or a page that is not a positive
 *   integer.
 */
export async function GET(request: Request) {
  return withMobileErrors('leaderboard/exp', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    if (!(await userHasProfile(auth.user.id))) return mobileError('profileRequired', 403);

    const params = new URL(request.url).searchParams;
    const period = params.get('period') ?? 'all-time';
    const rawPage = params.get('page');
    const page = rawPage === null ? 1 : Number(rawPage);
    if (!isValidPeriod(period) || !isValidPage(page)) {
      return mobileError('invalidInput', 400);
    }

    return mobileJson(await loadMobileExpLeaderboardPage(auth.user.id, { period, page }));
  });
}

export const OPTIONS = mobilePreflight;
