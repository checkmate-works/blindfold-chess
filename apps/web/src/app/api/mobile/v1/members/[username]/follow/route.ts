import type { NextResponse } from 'next/server';

import type { MobileFollowResult } from '@blindfold-chess/features/mobile-api';

import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
import { findMobileMemberId } from '@/lib/mobile-api/member-profile';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { followUser, unfollowByUsername } from '@/lib/social/follow-write';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ username: string }> };

/**
 * `POST /api/mobile/v1/members/[username]/follow` (`MobileFollowResult`):
 * the signed-in member follows `username`. The same core as the web's follow
 * button (`followUser`), with the web's rate limit, which `DELETE` shares.
 *
 * Idempotent, unlike the web's toggle: the request says which way it goes,
 * so one sent again (a retry after a lost answer, a double tap) ends in the
 * same state, where a toggle would undo itself. Following someone already
 * followed answers 200, and neither notifies them nor is logged again.
 *
 * The member is named by username, as on the profile this sits under, and
 * found by the same rule (`findMobileMemberId`): whoever has no profile for
 * the viewer cannot be followed either.
 *
 * One 404 for every reason a member is not shown, a block included. The web
 * says when a block is the reason; the app's profile never tells a viewer
 * that a member blocked them, and a different answer here would.
 *
 * - 401 `unauthorized` — signed out.
 * - 403 `banned` — the account is suspended.
 * - 403 `profileRequired` — the account has no profile yet (not registered).
 * - 429 `rateLimited` — the follow rate limit.
 * - 404 `notFound` — no such member, or one the viewer may not be shown:
 *   deleted, private, suspended, or a block either way.
 * - 422 `cannotFollowSelf` — `username` is the signed-in member.
 * - 200 `{ following: true }`.
 */
export function POST(request: Request, { params }: Params): Promise<NextResponse> {
  return withMobileErrors('members/[username]/follow', async () => {
    const auth = await authorizeMobileMember(request, { rateLimit: RATE_LIMITS.toggleFollow });
    if (!auth.ok) return auth.response;

    const { username } = await params;
    const memberId = await findMobileMemberId(auth.user.id, username);
    if (memberId === null) return mobileError('notFound', 404);
    if (memberId === auth.user.id) return mobileError('cannotFollowSelf', 422);

    await followUser(auth.user.id, memberId);
    const result: MobileFollowResult = { following: true };
    return mobileJson(result);
  });
}

/**
 * `DELETE /api/mobile/v1/members/[username]/follow` (`MobileFollowResult`):
 * the signed-in member stops following `username`. Idempotent, as `POST` is.
 *
 * Unlike `POST` it does not ask whether the viewer may be shown the member,
 * and has no 404: a username nobody has, a member not followed and the
 * viewer themselves all answer 200. "You do not follow them" is true of each,
 * so the answer discloses neither that a member exists nor that they are
 * private or blocked the viewer. It also lets a member who went private or
 * was suspended after being followed be unfollowed, and keeps a resent
 * unfollow from turning into an error because the member changed in between.
 *
 * - 401 `unauthorized`, 403 `banned`, 403 `profileRequired`,
 *   429 `rateLimited` — as for `POST`.
 * - 200 `{ following: false }` — every other request.
 */
export function DELETE(request: Request, { params }: Params): Promise<NextResponse> {
  return withMobileErrors('members/[username]/follow', async () => {
    const auth = await authorizeMobileMember(request, { rateLimit: RATE_LIMITS.toggleFollow });
    if (!auth.ok) return auth.response;

    const { username } = await params;
    await unfollowByUsername(auth.user.id, username);
    const result: MobileFollowResult = { following: false };
    return mobileJson(result);
  });
}

export const OPTIONS = mobilePreflight;
