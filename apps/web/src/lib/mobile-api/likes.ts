import type { NextResponse } from 'next/server';

import type { MobileLikeState } from '@blindfold-chess/features/mobile-api';
import 'server-only';

import { RATE_LIMITS } from '@/lib/security/rate-limit';

import { authorizeMobileRequest, readBearerToken } from './auth';
import { authorizeMobileMember } from './member-auth';
import { mobileError, mobileJson, mobilePreflight, withMobileErrors } from './response';

/**
 * Likes in the app: the heart on a featured problem's page and result and on
 * a public announcement. Only the viewer's own state and the total go over
 * the wire, never who liked: the app shows another member only on a line
 * that carries Report and Block for them and through a read that drops the
 * viewer's blocks ("Other members appear in two places" in
 * apps/mobile/CLAUDE.md), and a list of likers is neither.
 */

type Viewer = { ok: true; userId: string | undefined } | { ok: false; response: NextResponse };

/**
 * The reader of a like's state. Signed out (no token) is a valid answer, the
 * count alone; a token the Auth server rejects is a 401, so the app finds out
 * its session is gone rather than seeing every heart as unliked.
 */
export async function readLikeViewer(request: Request): Promise<Viewer> {
  if (!readBearerToken(request)) return { ok: true, userId: undefined };
  const auth = await authorizeMobileRequest(request, { allowBanned: true });
  return auth.ok ? { ok: true, userId: auth.user.id } : auth;
}

/**
 * The web's like guard (`authenticateGuardAndRequireProfile` with
 * `toggleLike`'s rate limit), for a bearer token. A signed-in user who has not
 * picked a username yet gets 403 `profileRequired`, as on the web: a like
 * names its liker in the owner's notification.
 */
export async function authorizeLiker(
  request: Request
): Promise<{ ok: true; userId: string } | { ok: false; response: NextResponse }> {
  const auth = await authorizeMobileMember(request, { rateLimit: RATE_LIMITS.toggleLike });
  if (!auth.ok) return auth;
  return { ok: true, userId: auth.user.id };
}

/** A toggle's outcome as the app reads it. */
export function likeToggleResponse(result: MobileLikeState | { error: string }): NextResponse {
  if ('error' in result) {
    return mobileError(result.error, result.error === 'notFound' ? 404 : 403);
  }
  return mobileJson({ liked: result.liked, likeCount: result.likeCount });
}

type LikeHandler<Params> = (
  request: Request,
  context: { params: Promise<Params> }
) => Promise<NextResponse>;

/**
 * `POST` and `DELETE` of a like's route: set and clear the signed-in member's
 * like (200 `{ liked, likeCount }`). Each names the state it wants rather
 * than toggling it, so a request sent again after a lost answer cannot turn
 * the like the other way.
 *
 * The guard is {@link authorizeLiker} for every one of them: 401 signed out,
 * 403 `banned` / `profileRequired`, 429 past the like rate limit. It runs
 * before `setLike`, which finds the liked thing and writes. `setLike` answers
 * `{ error: 'notFound' }` (404) for anything the app would not show the
 * member, so the route does not tell a hidden item from a missing one.
 */
export function likeRoutes<Params>(
  label: string,
  setLike: (like: {
    userId: string;
    params: Params;
    liked: boolean;
    request: Request;
  }) => Promise<MobileLikeState | { error: string }>
): {
  POST: LikeHandler<Params>;
  DELETE: LikeHandler<Params>;
  OPTIONS: typeof mobilePreflight;
} {
  const handler =
    (liked: boolean): LikeHandler<Params> =>
    (request, { params }) =>
      withMobileErrors(label, async () => {
        const liker = await authorizeLiker(request);
        if (!liker.ok) return liker.response;
        return likeToggleResponse(
          await setLike({ userId: liker.userId, params: await params, liked, request })
        );
      });
  return { POST: handler(true), DELETE: handler(false), OPTIONS: mobilePreflight };
}
