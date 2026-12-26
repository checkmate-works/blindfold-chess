import type { NextResponse } from 'next/server';

import 'server-only';

import { authorizeMobileMember } from './member-auth';
import { findMobileMemberId } from './member-profile';
import { mobileError, mobileJson, withMobileErrors } from './response';

/**
 * The `GET` of a list under a member's profile
 * (`/api/mobile/v1/members/[username]/…`), behind the profile's own guard:
 * signed out is 401, suspended 403 `banned`, unregistered 403
 * `profileRequired`, and 404 `notFound` for every member whose profile the
 * viewer may not be shown.
 *
 * @param label - The route's name in the error log.
 * @param list - Reads the page for a viewer who passed the guard.
 */
export function memberListRoute(
  label: string,
  list: (viewerId: string, memberId: string, query: URLSearchParams) => Promise<unknown>
) {
  return (
    request: Request,
    { params }: { params: Promise<{ username: string }> }
  ): Promise<NextResponse> =>
    withMobileErrors(label, async () => {
      const auth = await authorizeMobileMember(request);
      if (!auth.ok) return auth.response;

      const { username } = await params;
      const memberId = await findMobileMemberId(auth.user.id, username);
      if (memberId === null) return mobileError('notFound', 404);

      return mobileJson(await list(auth.user.id, memberId, new URL(request.url).searchParams));
    });
}
