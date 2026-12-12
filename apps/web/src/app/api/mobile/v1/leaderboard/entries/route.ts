import { userHasProfile } from '@/lib/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { loadMobileLeaderboardPage } from '@/lib/mobile-api/leaderboard';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';

import {
  isValidKey,
  isValidModule,
  isValidPage,
  isValidPeriod,
} from '@/app/[locale]/(public)/leaderboard/_lib/validators';

export const dynamic = 'force-dynamic';

/**
 * One page of a challenge leaderboard for the signed-in member
 * (`MobileLeaderboardPageResponse`):
 * `?module=<registry module>&key=<key>&period=all-time|weekly|monthly&page=<1..>`.
 * `period` defaults to `all-time` and `page` to 1.
 *
 * Only a registered member (one with a username) who is not suspended may
 * read it; signed out is 401, suspended 403 `banned`, unregistered 403
 * `profileRequired`. The rows show other members, and reporting or blocking
 * one of them is open only to registered members, so the app never has a
 * viewer who can see a member but cannot report or block them.
 *
 * Members in a block relationship with the viewer are left out of `entries`
 * while ranks and `totalCount` stay the board's own; what each row may say
 * about another member is decided in `toMobileLeaderboardEntry`.
 *
 * - 400 `invalidInput` — an unknown module, period or key, or a page that is
 *   not a positive integer.
 */
export async function GET(request: Request) {
  return withMobileErrors('leaderboard/entries', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    if (!(await userHasProfile(auth.user.id))) return mobileError('profileRequired', 403);

    const params = new URL(request.url).searchParams;
    const moduleName = params.get('module') ?? '';
    const key = params.get('key') ?? '';
    const period = params.get('period') ?? 'all-time';
    const rawPage = params.get('page');
    const page = rawPage === null ? 1 : Number(rawPage);
    if (
      !isValidModule(moduleName) ||
      !isValidPeriod(period) ||
      !isValidKey(moduleName, key) ||
      !isValidPage(page)
    ) {
      return mobileError('invalidInput', 400);
    }

    return mobileJson(
      await loadMobileLeaderboardPage(auth.user.id, { module: moduleName, key, period, page })
    );
  });
}

export const OPTIONS = mobilePreflight;
