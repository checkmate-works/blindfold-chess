import type { NextResponse } from 'next/server';

import 'server-only';

import { parsePageParam } from '@/lib/pagination';
import type { PositionKind } from '@/lib/positions/kind';

import { authorizeMobileRequest, readBearerToken } from './auth';
import { listLikedMobileProblems } from './liked';
import { authorizeMobileMember } from './member-auth';
import { listOwnMobileProblems } from './own-problems';
import { mobileError, mobileJson, withMobileErrors } from './response';

/**
 * The `GET` of `puzzles/[id]` and `position-memory/[id]`: a featured problem
 * for anyone, or one the app offers the caller (`offeredProblemsSql`: their
 * own, or a puzzle of another member that passed the text check). 404 for any
 * other.
 *
 * The featured set is read first and without looking at the token, so a page
 * open to everyone costs no call to the Auth server and still opens for an
 * app whose session has expired. Only an id outside it is worth asking who
 * the caller is; a token refused there is a 401, on which the app refreshes
 * its session and asks again.
 */
export function problemGet<T extends object>(
  route: string,
  load: (id: string, viewerId?: string) => Promise<T | null>
) {
  return (
    request: Request,
    { params }: { params: Promise<{ id: string }> }
  ): Promise<NextResponse> =>
    withMobileErrors(route, async () => {
      const { id } = await params;
      const featured = await load(id);
      if (featured) return mobileJson(featured);
      if (!readBearerToken(request)) return mobileError('notFound', 404);
      const auth = await authorizeMobileRequest(request);
      if (!auth.ok) return auth.response;
      const offered = await load(id, auth.user.id);
      return offered ? mobileJson(offered) : mobileError('notFound', 404);
    });
}

/**
 * The `GET` of one of the member's own lists, a page at a time (`?page=`
 * 1-based), for a registered member: signed out is 401, suspended 403
 * `banned`, unregistered 403 `profileRequired`.
 */
function memberProblemsGet(
  route: string,
  readPage: (viewerId: string, page: number) => Promise<object>
) {
  return (request: Request): Promise<NextResponse> =>
    withMobileErrors(route, async () => {
      const auth = await authorizeMobileMember(request);
      if (!auth.ok) return auth.response;
      const page = parsePageParam(new URL(request.url).searchParams.get('page'));
      return mobileJson(await readPage(auth.user.id, page));
    });
}

/** `puzzles/mine` and `position-memory/mine` (`MobileOwnProblemsPage`). */
export function ownProblemsGet(route: string, kind: PositionKind) {
  return memberProblemsGet(route, (viewerId, page) => listOwnMobileProblems(viewerId, kind, page));
}

/** `puzzles/liked` and `position-memory/liked` (`MobileLikedProblemsPage`). */
export function likedProblemsGet(route: string, kind: PositionKind) {
  return memberProblemsGet(route, (viewerId, page) =>
    listLikedMobileProblems(viewerId, kind, page)
  );
}
