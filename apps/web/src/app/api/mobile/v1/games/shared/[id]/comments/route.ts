import { after } from 'next/server';

import type {
  MobileGameComment,
  MobileGameCommentCreateRequest,
  MobileGameCommentCreateResponse,
  MobileGameCommentsResponse,
} from '@blindfold-chess/features/mobile-api';

import { userHasProfile } from '@/lib/auth';
import { checkGameCommentTextNow } from '@/lib/content/check-unchecked-game-comment-texts';
import {
  type AddedGameComment,
  addGameCommentForUser,
  gameCommentWriteErrorStatus,
  getGameCommentThreadId,
} from '@/lib/games/game-comment-writes';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { loadMobileGameComments } from '@/lib/mobile-api/game-comments';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { isMobileSharedGameShown } from '@/lib/mobile-api/shared-games';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/**
 * The comments on the published game `id` that the signed-in member may be
 * shown (`MobileGameCommentsResponse`): threads oldest first, each top-level
 * comment followed by its thread's replies oldest first.
 *
 * The guard is the game's page's: signed out is 401, suspended 403
 * `banned`, unregistered 403 `profileRequired`. 404 `notFound` for every
 * game the member may not be shown, whatever the reason, so the answer
 * cannot tell them that its author blocked them. Which comments are sent
 * (checked text, a nameable author, no block either way, no open report by
 * the member, a parent that is sent too) is `loadMobileGameComments`; the
 * member's own comments are sent before the check passes them, marked
 * `checked: false`.
 */
export async function GET(request: Request, { params }: Params) {
  return withMobileErrors('games/shared/[id]/comments', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    if (!(await userHasProfile(auth.user.id))) return mobileError('profileRequired', 403);

    const { id } = await params;
    const comments = await loadMobileGameComments(auth.user.id, id);
    return comments
      ? mobileJson(comments satisfies MobileGameCommentsResponse)
      : mobileError('notFound', 404);
  });
}

/**
 * Posts the signed-in member's comment on the published game `id`, or a
 * reply to one of its comments (`MobileGameCommentCreateRequest`), and
 * answers 201 with the comment as the member now sees it
 * (`MobileGameCommentCreateResponse`).
 *
 * The guard is the web's comment guard: the same rate limit, and a
 * registered member who is not suspended (401 signed out, 403 `banned` /
 * `profileRequired`). The game must be one the app may show the member
 * (`isMobileSharedGameShown`), which is narrower than the web's public
 * games; 404 `notFound` otherwise, the answer its page gives. The rest is
 * `addGameCommentForUser`, shared with the web: 403 for the terms and for a
 * block, 404 `notFound` for a reply to a missing comment, 422 for the body
 * errors and a blocked word (`moderation.inappropriateContent`, the web's
 * string). `ply` is not read for a reply, which takes its parent's. A body
 * that is not a JSON object is 400 `invalid_input`.
 *
 * The new comment is sent to the text check once the response is out; until
 * the check passes it others do not see it, hence `checked: false`.
 */
export async function POST(request: Request, { params }: Params) {
  return withMobileErrors('games/shared/[id]/comments', async () => {
    const auth = await authorizeMobileRequest(request, {
      rateLimit: RATE_LIMITS.createGameComment,
    });
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;
    if (!(await userHasProfile(userId))) return mobileError('profileRequired', 403);

    const body = await readJsonBody(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return mobileError('invalid_input', 400);
    }
    const fields = body as Partial<Record<keyof MobileGameCommentCreateRequest, unknown>>;

    const { id } = await params;
    if (!(await isMobileSharedGameShown(userId, id))) return mobileError('notFound', 404);

    const isReply = fields.parentId != null;
    const result = await addGameCommentForUser(userId, {
      gameId: id,
      ply: isReply ? null : fields.ply,
      parentId: fields.parentId,
      body: fields.body,
    });
    if (!result.ok) {
      const { error, status } = gameCommentWriteErrorStatus(result.error);
      return mobileError(error, status);
    }

    const { comment } = result;
    after(() => checkGameCommentTextNow(comment.id));
    const threadId = comment.parentId ? await getGameCommentThreadId(comment.parentId) : null;
    return mobileJson(
      { comment: toOwnNewComment(comment, threadId) } satisfies MobileGameCommentCreateResponse,
      { status: 201 }
    );
  });
}

/**
 * A comment just written, as its author sees it: their own (`self`, so no
 * `author`), not yet passed by the text check, unedited and unliked.
 */
function toOwnNewComment(comment: AddedGameComment, threadId: string | null): MobileGameComment {
  return {
    id: comment.id,
    ply: comment.ply,
    parentId: comment.parentId,
    threadId,
    body: comment.body,
    createdAt: comment.createdAt.toISOString(),
    edited: false,
    likeCount: 0,
    liked: false,
    author: null,
    self: true,
    checked: false,
  };
}

export const OPTIONS = mobilePreflight;
