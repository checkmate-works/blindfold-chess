import { supportedLocaleOrDefault } from '@/i18n/supported-locale';

import { memberListRoute } from '@/lib/mobile-api/member-list-route';
import { mobilePreflight } from '@/lib/mobile-api/response';
import { listMobileSharedGamesByAuthor } from '@/lib/mobile-api/shared-games';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

/**
 * `GET /api/mobile/v1/members/[username]/games`: one page of the games a
 * member published, newest first (`MobileSharedGamesPage`; `?page=` 1-based,
 * `?locale=` the language of the opening names).
 *
 * The games are those the shared list (`/games/shared`) would show the
 * viewer, narrowed to this author: another member's title and description
 * reach the app only once the text check passed them. On the viewer's own
 * profile they are sent checked or not, as by `/games/shared/mine`.
 *
 * The same guard as the profile it is listed on: signed out is 401,
 * suspended 403 `banned`, unregistered 403 `profileRequired`, and 404
 * `notFound` for every member whose profile the viewer may not be shown. That
 * 404 is why this is a route under the member and not an `?author=` of the
 * shared list, which has no member to be missing.
 */
export const GET = memberListRoute('members/[username]/games', (viewerId, memberId, query) =>
  listMobileSharedGamesByAuthor(viewerId, memberId, {
    page: parsePageParam(query.get('page')),
    locale: supportedLocaleOrDefault(query.get('locale')),
  })
);

export const OPTIONS = mobilePreflight;
