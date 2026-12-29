import type { NextResponse } from 'next/server';

import { MOBILE_PROBLEM_SORTS, type MobileProblemSort } from '@blindfold-chess/features/mobile-api';
import 'server-only';

import { parsePageParam } from '@/lib/pagination';
import type { PositionKind } from '@/lib/positions/kind';
import { RATE_LIMITS, type RateLimitConfig } from '@/lib/security/rate-limit';

import { authorizeMobileRequest, readBearerToken } from './auth';
import { listLikedMobileProblems } from './liked';
import { authorizeMobileMember } from './member-auth';
import { listOwnMobileProblems } from './own-problems';
import { listMobileProblemCatalog } from './problem-catalog';
import { loadMobileProblemHistory } from './problem-history';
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
 * own, or another member's that passed the text check). 404 for any other.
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
 * The `GET` of `puzzles/[id]/history` and `position-memory/[id]/history`
 * (`MobileProblemHistory`): the edits of a problem the app offers the caller,
 * a featured one also without a token. 404 for any other.
 *
 * Unlike {@link problemGet}, a token that was sent is looked at first, for a
 * featured problem as well. The page of a featured problem is the same for
 * everyone, but its history is not: who the viewer is decides whether the
 * earlier texts are sent. Answering before asking would tell an author that
 * their own words are withheld. So a refused token is refused here, with the
 * 401 on which the app refreshes its session and asks again, rather than
 * answered as if nobody were signed in.
 */
export function problemHistoryGet(route: string, kind: PositionKind) {
  return (request: Request, { params }: ProblemParams): Promise<NextResponse> =>
    withMobileErrors(route, async () => {
      const { id } = await params;
      let viewerId: string | undefined;
      if (readBearerToken(request)) {
        const auth = await authorizeMobileRequest(request);
        if (!auth.ok) return auth.response;
        viewerId = auth.user.id;
      }
      const history = await loadMobileProblemHistory(kind, id, viewerId);
      return history ? mobileJson(history) : mobileError('notFound', 404);
    });
}

/**
 * The `GET` of a list of problems for a registered member, a page at a time
 * (`?page=` 1-based): signed out is 401, suspended 403 `banned`, unregistered
 * 403 `profileRequired`.
 */
function memberProblemsGet(
  route: string,
  readPage: (viewerId: string, page: number, query: URLSearchParams) => Promise<object>
) {
  return (request: Request): Promise<NextResponse> =>
    withMobileErrors(route, async () => {
      const auth = await authorizeMobileMember(request);
      if (!auth.ok) return auth.response;
      const query = new URL(request.url).searchParams;
      return mobileJson(await readPage(auth.user.id, parsePageParam(query.get('page')), query));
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

/** The `?sort=` the app sent, or `new` for a missing or unknown one. */
function parseSort(value: string | null): MobileProblemSort {
  return MOBILE_PROBLEM_SORTS.find((sort) => sort === value) ?? 'new';
}

/**
 * `puzzles/browse` and `position-memory/browse` (`MobileProblemCatalogPage`;
 * `?sort=new|popular|active`): what members submitted, newest first by
 * default. For registered members only, because a problem is text a member
 * wrote, and nobody else can report it or block its author.
 */
export function browseProblemsGet(route: string, kind: PositionKind) {
  return memberProblemsGet(route, (viewerId, page, query) =>
    listMobileProblemCatalog(viewerId, kind, { sort: parseSort(query.get('sort')), page })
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
