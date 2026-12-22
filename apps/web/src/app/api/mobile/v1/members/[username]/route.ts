import type { NextResponse } from 'next/server';

import { authorizeMobileMember } from '@/lib/mobile-api/member-auth';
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
 * (`loadMobileMemberProfile`). The answer also says whether the viewer
 * follows the member (`following`), which the profile's Follow button shows.
 */
export function GET(
  request: Request,
  { params }: { params: Promise<{ username: string }> }
): Promise<NextResponse> {
  return withMobileErrors('members/[username]', async () => {
    const auth = await authorizeMobileMember(request);
    if (!auth.ok) return auth.response;
    const { username } = await params;
    const profile = await loadMobileMemberProfile(auth.user.id, username);
    return profile ? mobileJson(profile) : mobileError('notFound', 404);
  });
}

export const OPTIONS = mobilePreflight;
