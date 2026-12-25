import type { NextResponse } from 'next/server';

import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { findMobileMemberId } from '@/lib/mobile-api/member-profile';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { listMobileTopicPostsByAuthor, mobileTopicLocale } from '@/lib/mobile-api/topic-posts';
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
export function GET(
  request: Request,
  { params }: { params: Promise<{ username: string }> }
): Promise<NextResponse> {
  return withMobileErrors('members/[username]/posts', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;

    const { username } = await params;
    const memberId = await findMobileMemberId(auth.user.id, username);
    if (memberId === null) return mobileError('notFound', 404);

    const query = new URL(request.url).searchParams;
    return mobileJson(
      await listMobileTopicPostsByAuthor(auth.user.id, memberId, {
        page: parsePageParam(query.get('page')),
        locale: mobileTopicLocale(query.get('locale')),
      })
    );
  });
}

export const OPTIONS = mobilePreflight;
