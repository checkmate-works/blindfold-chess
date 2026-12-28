import type { NextResponse } from 'next/server';

import type { MobileLikeState } from '@blindfold-chess/features/mobile-api';
import 'server-only';

import { getLikeMeta } from '@/lib/db/like-queries';
import { POSITION_LIKE_TARGET, togglePositionLikeForUser } from '@/lib/positions/like-actions';

import { authorizeLiker, likeToggleResponse, readLikeViewer } from './likes';
import { mobileError, mobileJson, withMobileErrors } from './response';

type Context = { params: Promise<{ id: string }> };
type Handler = (request: Request, context: Context) => Promise<NextResponse>;

/**
 * Sets the member's like on the problem `id` to `liked` and answers the
 * result. Asking for the state the like is already in changes nothing, so a
 * retried request cannot undo itself. A fresh like goes through the web's
 * toggle, so it notifies the author as a like on the web does.
 *
 * The caller has authenticated the member and checked that the app shows
 * them the problem.
 */
export async function setMobileProblemLike(
  userId: string,
  id: string,
  liked: boolean
): Promise<MobileLikeState | { error: string }> {
  const { likedByMe, likeCount } = await getLikeMeta(POSITION_LIKE_TARGET, id, userId);
  return likedByMe === liked ? { liked, likeCount } : togglePositionLikeForUser(userId, id);
}

/**
 * The `GET`, `POST`, `PUT` and `DELETE` of `puzzles/[id]/like` and
 * `position-memory/[id]/like`.
 *
 * `GET` answers `{ liked, likeCount }`; signed out, `liked` is false. `POST`
 * toggles the signed-in user's like, as the web's like button does; the
 * installed app versions depend on that. `PUT` sets the like and `DELETE`
 * clears it, whatever it was, which is what a heart in a list needs: a
 * request sent again after a lost answer must not undo itself.
 *
 * `isOffered` says whether `id` is a problem the app offers the viewer: see
 * `offeredProblemsSql`. Any other id is 404 `notFound` on all of them, so the
 * route does not tell a hidden problem from a missing one. The caller is identified before
 * that lookup, so a request that may not like at all gets its own error
 * whatever id it names.
 */
export function problemLikeHandlers(
  route: string,
  isOffered: (id: string, viewerId?: string) => Promise<boolean>
): { GET: Handler; POST: Handler; PUT: Handler; DELETE: Handler } {
  const writeLike =
    (
      write: (userId: string, id: string) => Promise<MobileLikeState | { error: string }>
    ): Handler =>
    (request, { params }) =>
      withMobileErrors(route, async () => {
        const { id } = await params;
        const liker = await authorizeLiker(request);
        if (!liker.ok) return liker.response;
        if (!(await isOffered(id, liker.userId))) return mobileError('notFound', 404);
        return likeToggleResponse(await write(liker.userId, id));
      });
  return {
    GET: (request, { params }) =>
      withMobileErrors(route, async () => {
        const { id } = await params;
        const viewer = await readLikeViewer(request);
        if (!viewer.ok) return viewer.response;
        if (!(await isOffered(id, viewer.userId))) return mobileError('notFound', 404);
        const meta = await getLikeMeta(POSITION_LIKE_TARGET, id, viewer.userId);
        return mobileJson({ liked: meta.likedByMe, likeCount: meta.likeCount });
      }),
    POST: writeLike(togglePositionLikeForUser),
    PUT: writeLike((userId, id) => setMobileProblemLike(userId, id, true)),
    DELETE: writeLike((userId, id) => setMobileProblemLike(userId, id, false)),
  };
}
