import type { NextResponse } from 'next/server';

import { userHasProfile } from '@/lib/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { loadMobileMemberProfile } from '@/lib/mobile-api/member-profile';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

/**
 * `GET /api/mobile/v1/members/[username]` (`MobileMemberProfileResponse`).
 *
 * Only a registered member (one with a username) who is not suspended may
 * read it, as a leaderboard row or a problem's author: signed out is 401,
 * suspended 403 `banned`, unregistered 403 `profileRequired`. The answer
 * names another member, and only a registered member can report or block
 * one. 404 `notFound` for every member the viewer may not be shown
 * (`loadMobileMemberProfile`).
 */
export function GET(
  request: Request,
  { params }: { params: Promise<{ username: string }> }
): Promise<NextResponse> {
  return withMobileErrors('members/[username]', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    if (!(await userHasProfile(auth.user.id))) return mobileError('profileRequired', 403);
    const { username } = await params;
    const profile = await loadMobileMemberProfile(auth.user.id, username);
    return profile ? mobileJson(profile) : mobileError('notFound', 404);
  });
}

export const OPTIONS = mobilePreflight;
