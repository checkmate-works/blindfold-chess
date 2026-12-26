import { listMobileMemberArticlesByAuthor } from '@/lib/mobile-api/member-articles';
import { memberListRoute } from '@/lib/mobile-api/member-list-route';
import { mobilePreflight } from '@/lib/mobile-api/response';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

/**
 * `GET /api/mobile/v1/members/[username]/articles`: one page of the member
 * articles a member published, newest first (`MobileMemberArticlesPage`;
 * `?page=` 1-based).
 *
 * Another member's article is listed only once the text check passed its
 * current title, excerpt and body; on the viewer's own profile theirs are
 * listed checked or not. The same guard as the profile it is listed on:
 * signed out is 401, suspended 403 `banned`, unregistered 403
 * `profileRequired`, and 404 `notFound` for every member whose profile the
 * viewer may not be shown.
 */
export const GET = memberListRoute('members/[username]/articles', (viewerId, memberId, query) =>
  listMobileMemberArticlesByAuthor(viewerId, memberId, parsePageParam(query.get('page')))
);

export const OPTIONS = mobilePreflight;
