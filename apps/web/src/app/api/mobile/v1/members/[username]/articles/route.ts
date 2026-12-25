import type { NextResponse } from 'next/server';

import { listMobileMemberArticlesByAuthor } from '@/lib/mobile-api/member-articles';
import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { findMobileMemberId } from '@/lib/mobile-api/member-profile';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';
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
export function GET(
  request: Request,
  { params }: { params: Promise<{ username: string }> }
): Promise<NextResponse> {
  return withMobileErrors('members/[username]/articles', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;

    const { username } = await params;
    const memberId = await findMobileMemberId(auth.user.id, username);
    if (memberId === null) return mobileError('notFound', 404);

    return mobileJson(
      await listMobileMemberArticlesByAuthor(
        auth.user.id,
        memberId,
        parsePageParam(new URL(request.url).searchParams.get('page'))
      )
    );
  });
}

export const OPTIONS = mobilePreflight;
