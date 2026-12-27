import { supportedLocaleOrDefault } from '@/i18n/supported-locale';

import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { listLikedMobileSharedGames } from '@/lib/mobile-api/shared-games';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

/**
 * One page of the published games the signed-in member liked, the latest like
 * first (`MobileSharedGamesPage`; `?page=` 1-based, `?locale=` the language of
 * the opening names). The same guard as the shared list.
 */
export async function GET(request: Request) {
  return withMobileErrors('games/shared/liked', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;

    const query = new URL(request.url).searchParams;
    return mobileJson(
      await listLikedMobileSharedGames(auth.user.id, {
        page: parsePageParam(query.get('page')),
        locale: supportedLocaleOrDefault(query.get('locale')),
      })
    );
  });
}

export const OPTIONS = mobilePreflight;
