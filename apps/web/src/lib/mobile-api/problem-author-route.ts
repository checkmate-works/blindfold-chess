import type { NextResponse } from 'next/server';

import 'server-only';

import type { PositionKind } from '@/lib/positions/kind';

import { authorizeMobileMember } from './member-auth';
import { loadMobileProblemAuthor } from './problem-author';
import { mobileError, mobileJson, withMobileErrors } from './response';

/**
 * The `GET` of `puzzles/[id]/author` and `position-memory/[id]/author`
 * (`MobileProblemAuthorResponse`).
 *
 * Only a registered member (one with a username) who is not suspended may
 * read it, exactly as the leaderboard rows: signed out is 401, suspended 403
 * `banned`, unregistered 403 `profileRequired`. The answer names another
 * member, and reporting or blocking a member is open only to registered
 * members, so the app never has a viewer who can see an author but cannot
 * report or block them. That is also why the author is not a field of the
 * problem itself, which is public and read without a token.
 *
 * 404 `notFound` for an id outside the featured set that is not the viewer's
 * own problem, so the route cannot be
 * used to look up who wrote a problem of the user-submitted pool.
 */
export function problemAuthorGet(route: string, kind: PositionKind) {
  return (
    request: Request,
    { params }: { params: Promise<{ id: string }> }
  ): Promise<NextResponse> =>
    withMobileErrors(route, async () => {
      const auth = await authorizeMobileMember(request);
      if (!auth.ok) return auth.response;
      const { id } = await params;
      const author = await loadMobileProblemAuthor(auth.user.id, kind, id);
      return author ? mobileJson(author) : mobileError('notFound', 404);
    });
}
