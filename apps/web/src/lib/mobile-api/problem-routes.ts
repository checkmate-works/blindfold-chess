import type { NextResponse } from 'next/server';

import 'server-only';

import { parsePageParam } from '@/lib/pagination';
import type { PositionKind } from '@/lib/positions/kind';
import { RATE_LIMITS, type RateLimitConfig } from '@/lib/security/rate-limit';

import { authorizeMobileRequest, readBearerToken } from './auth';
import { listLikedMobileProblems } from './liked';
import { authorizeMobileMember } from './member-auth';
import { listOwnMobileProblems } from './own-problems';
import {
  deleteMobileProblem,
  readProblemEditSource,
  readProblemUpdateRequest,
  updateMobileProblem,
} from './problem-writes';
import { mobileError, mobileJson, readJsonBody, withMobileErrors } from './response';

type ProblemParams = { params: Promise<{ id: string }> };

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
  return (request: Request, { params }: ProblemParams): Promise<NextResponse> =>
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

/** The web's own limits, so the web and the app spend one budget per member. */
const WRITE_LIMITS: Record<PositionKind, { update: RateLimitConfig; remove: RateLimitConfig }> = {
  puzzle: { update: RATE_LIMITS.updatePuzzle, remove: RATE_LIMITS.deletePuzzle },
  memory: { update: RATE_LIMITS.updatePosition, remove: RATE_LIMITS.deletePosition },
};

/**
 * The `GET` of `puzzles/[id]/edit` and `position-memory/[id]/edit`: what the
 * author's edit starts from (`MobileProblemEditSource`), for the author only.
 * 404 `notFound` for any problem that is not theirs to edit, whatever the
 * reason.
 */
export function problemEditGet(route: string, kind: PositionKind) {
  return (request: Request, { params }: ProblemParams): Promise<NextResponse> =>
    withMobileErrors(route, async () => {
      const auth = await authorizeMobileRequest(request);
      if (!auth.ok) return auth.response;
      const { id } = await params;
      const source = await readProblemEditSource(auth.user.id, kind, id);
      return source ? mobileJson(source) : mobileError('notFound', 404);
    });
}

/**
 * The `PATCH` of `puzzles/[id]` and `position-memory/[id]`: the author's edit
 * (`MobileProblemUpdateRequest`), answered with `MobileProblemUpdated`. The
 * cache expiry and the text check are the shared core's, not repeated here.
 */
export function problemPatch(route: string, kind: PositionKind) {
  return (request: Request, { params }: ProblemParams): Promise<NextResponse> =>
    withMobileErrors(route, async () => {
      const auth = await authorizeMobileRequest(request, { rateLimit: WRITE_LIMITS[kind].update });
      if (!auth.ok) return auth.response;

      const write = readProblemUpdateRequest(await readJsonBody(request), kind);
      if ('error' in write) return mobileError(write.error, write.status);

      const { id } = await params;
      const result = await updateMobileProblem(auth.user.id, kind, id, write);
      return 'error' in result ? mobileError(result.error, result.status) : mobileJson(result);
    });
}

/**
 * The `DELETE` of `puzzles/[id]` and `position-memory/[id]`: the author's
 * deletion of their problem, 200 `{ success: true }`.
 */
export function problemDelete(route: string, kind: PositionKind) {
  return (request: Request, { params }: ProblemParams): Promise<NextResponse> =>
    withMobileErrors(route, async () => {
      const auth = await authorizeMobileRequest(request, { rateLimit: WRITE_LIMITS[kind].remove });
      if (!auth.ok) return auth.response;
      const { id } = await params;
      const result = await deleteMobileProblem(auth.user.id, kind, id);
      return 'error' in result ? mobileError(result.error, result.status) : mobileJson(result);
    });
}
