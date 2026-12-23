import type { NextResponse } from 'next/server';

import 'server-only';

import { getLikeMeta } from '@/lib/db/like-queries';
import { POSITION_LIKE_TARGET, togglePositionLikeForUser } from '@/lib/positions/like-actions';

import { authorizeLiker, likeToggleResponse, readLikeViewer } from './likes';
import { mobileError, mobileJson, withMobileErrors } from './response';

type Context = { params: Promise<{ id: string }> };
type Handler = (request: Request, context: Context) => Promise<NextResponse>;

/**
 * The `GET` and `POST` of `puzzles/[id]/like` and `position-memory/[id]/like`.
 *
 * `GET` answers `{ liked, likeCount }`; signed out, `liked` is false. `POST`
 * toggles the signed-in user's like, as the web's like button does.
 *
 * `isOffered` says whether `id` is a problem the app offers the viewer: one of
 * the featured set, or their own. Any other id is 404 `notFound` on both, so the route cannot be used to read or
 * write likes on the user-submitted pool. The caller is identified before
 * that lookup, so a request that may not like at all gets its own error
 * whatever id it names.
 */
export function problemLikeHandlers(
  route: string,
  isOffered: (id: string, viewerId?: string) => Promise<boolean>
): { GET: Handler; POST: Handler } {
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
    POST: (request, { params }) =>
      withMobileErrors(route, async () => {
        const { id } = await params;
        const liker = await authorizeLiker(request);
        if (!liker.ok) return liker.response;
        if (!(await isOffered(id, liker.userId))) return mobileError('notFound', 404);
        return likeToggleResponse(await togglePositionLikeForUser(liker.userId, id));
      }),
  };
}
