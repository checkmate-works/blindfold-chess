import { userHasProfile } from '@/lib/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { listOwnMobileSharedGames, mobileSharedGamesLocale } from '@/lib/mobile-api/shared-games';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

/**
 * One page of the signed-in member's own published games, newest first
 * (`MobileSharedGamesPage`, 20 a page; `?page=` 1-based, `?locale=` the
 * language of the opening names). Their games are sent whether or not the
 * text check has passed them yet, each `self: true` with `checked` saying
 * which, so a game just published is there at once.
 *
 * The same guard as the shared list: signed out is 401, suspended 403
 * `banned`, unregistered 403 `profileRequired`.
 */
export async function GET(request: Request) {
  return withMobileErrors('games/shared/mine', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    if (!(await userHasProfile(auth.user.id))) return mobileError('profileRequired', 403);

    const query = new URL(request.url).searchParams;
    return mobileJson(
      await listOwnMobileSharedGames(auth.user.id, {
        page: parsePageParam(query.get('page')),
        locale: mobileSharedGamesLocale(query.get('locale')),
      })
    );
  });
}

export const OPTIONS = mobilePreflight;
