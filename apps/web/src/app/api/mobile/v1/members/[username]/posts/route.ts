import { supportedLocaleOrDefault } from '@/i18n/supported-locale';

import { memberListRoute } from '@/lib/mobile-api/member-list-route';
import { mobilePreflight } from '@/lib/mobile-api/response';
import { listMobileTopicPostsByAuthor } from '@/lib/mobile-api/topic-posts';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

/**
 * `GET /api/mobile/v1/members/[username]/posts`: one page of the posts a
 * member wrote under squares and openings, newest first
 * (`MobileTopicPostsPage`; `?page=` 1-based, `?locale=` the language of the
 * opening names), under the rules of every list of posts: another member's
 * text reaches the app only once the check passed it. On the viewer's own
 * profile their posts are sent checked or not.
 *
 * The same guard as the profile it is listed on and as the member's games:
 * 404 `notFound` for every member whose profile the viewer may not be shown.
 */
export const GET = memberListRoute('members/[username]/posts', (viewerId, memberId, query) =>
  listMobileTopicPostsByAuthor(viewerId, memberId, {
    page: parsePageParam(query.get('page')),
    locale: supportedLocaleOrDefault(query.get('locale')),
  })
);

export const OPTIONS = mobilePreflight;
