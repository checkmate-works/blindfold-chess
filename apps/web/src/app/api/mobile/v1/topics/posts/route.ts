import { supportedLocaleOrDefault } from '@/i18n/supported-locale';

import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { listRecentMobileTopicPosts } from '@/lib/mobile-api/topic-posts';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

/**
 * `GET /api/mobile/v1/topics/posts`: one page of the newest posts under
 * every square and opening (`MobileTopicPostsPage`; `?page=` 1-based,
 * `?locale=` the language of the opening names). Other members' text: a
 * signed-in member with a username only (401, 403 `banned`, 403
 * `profileRequired` otherwise), under the rules of `topic-posts.ts`.
 */
export function GET(request: Request) {
  return withMobileErrors('topics/posts', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;
    const query = new URL(request.url).searchParams;
    return mobileJson(
      await listRecentMobileTopicPosts(auth.user.id, {
        page: parsePageParam(query.get('page')),
        locale: supportedLocaleOrDefault(query.get('locale')),
      })
    );
  });
}

export const OPTIONS = mobilePreflight;
