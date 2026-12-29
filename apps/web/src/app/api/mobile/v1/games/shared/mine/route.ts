import { supportedLocaleOrDefault } from '@/i18n/supported-locale';

import { parseSharedGamesSort } from '@/lib/games/shared-sort';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { listOwnMobileSharedGames } from '@/lib/mobile-api/shared-games';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

/**
 * One page of the signed-in member's own published games
 * (`MobileSharedGamesPage`; `?sort=` one of the shared list's orders, `new`
 * when missing or unknown, `?page=` 1-based, `?locale=` the language of the
 * opening names). Their games are sent whether or not the
 * text check has passed them yet, each `self: true` with `checked` saying
 * which, so a game just published is there at once.
 *
 * The same guard as the shared list: signed out is 401, suspended 403
 * `banned`, unregistered 403 `profileRequired`.
 */
export async function GET(request: Request) {
  return withMobileErrors('games/shared/mine', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;

    const query = new URL(request.url).searchParams;
    return mobileJson(
      await listOwnMobileSharedGames(auth.user.id, {
        sort: parseSharedGamesSort(query.get('sort') ?? undefined),
        page: parsePageParam(query.get('page')),
        locale: supportedLocaleOrDefault(query.get('locale')),
      })
    );
  });
}

export const OPTIONS = mobilePreflight;
