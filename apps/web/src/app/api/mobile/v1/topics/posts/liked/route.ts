import { supportedLocaleOrDefault } from '@/i18n/supported-locale';

import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { listLikedMobileTopicPosts } from '@/lib/mobile-api/topic-posts';
import { parsePageParam } from '@/lib/pagination';

export const dynamic = 'force-dynamic';

/**
 * `GET /api/mobile/v1/topics/posts/liked`: one page of the posts under a
 * square or an opening that the signed-in member liked, the latest like
 * first (`MobileTopicPostsPage`). The same guard and rules as every list of
 * posts, so each row opens.
 */
export function GET(request: Request) {
  return withMobileErrors('topics/posts/liked', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;
    const query = new URL(request.url).searchParams;
    return mobileJson(
      await listLikedMobileTopicPosts(auth.user.id, {
        page: parsePageParam(query.get('page')),
        locale: supportedLocaleOrDefault(query.get('locale')),
      })
    );
  });
}

export const OPTIONS = mobilePreflight;
