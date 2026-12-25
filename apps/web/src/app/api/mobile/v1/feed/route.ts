import { listMobileFeed } from '@/lib/mobile-api/feed';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { mobileSharedGamesLocale } from '@/lib/mobile-api/shared-games';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

/**
 * One page of the home timeline for the signed-in member (`MobileFeedPage`),
 * newest first: `?page=` 1-based, `?locale=` the language the opening names
 * are sent in. A page can hold fewer items than a full one and still be
 * followed by another; only `hasMore` says whether it is.
 *
 * Only a registered member who is not suspended may read it; signed out is
 * 401, suspended 403 `banned`, unregistered 403 `profileRequired`: every item
 * names a member, and only a registered member can report or block one. 503
 * when the viewer's blocks cannot be read.
 */
export async function GET(request: Request) {
  return withMobileErrors('feed', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;

    const query = new URL(request.url).searchParams;
    return mobileJson(
      await listMobileFeed(auth.user.id, {
        page: parsePageParam(query.get('page')),
        locale: mobileSharedGamesLocale(query.get('locale')),
      })
    );
  });
}

export const OPTIONS = mobilePreflight;
