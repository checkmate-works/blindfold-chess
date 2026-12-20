import { after } from 'next/server';

import type { MobileGameCommentEditRequest } from '@blindfold-chess/features/mobile-api';

import { userHasProfile } from '@/lib/auth';
import { checkGameCommentTextNow } from '@/lib/content/check-unchecked-game-comment-texts';
import {
  type GameCommentWriteFailure,
  deleteGameCommentForUser,
  editGameCommentForUser,
  gameCommentWriteErrorStatus,
} from '@/lib/games/game-comment-writes';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { UUID_RE } from '@/lib/validations/uuid';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string; commentId: string }> };

/** A refused edit or delete as the app reads it (`gameCommentWriteErrorStatus`). */
function refusal(result: GameCommentWriteFailure) {
  const { error, status } = gameCommentWriteErrorStatus(result.error);
  return mobileError(error, status);
}

/**
 * The signed-in member's edit of their own comment `commentId` on the game
 * `id` (`MobileGameCommentEditRequest`): 200 `{ success: true }`. The guard
 * and the rules are the web's edit (`editGameCommentForUser`, with the web's
 * rate limit): 404 `notFound` for a comment that is missing, deleted, on
 * another game or someone else's, so the app cannot learn that another
 * member's comment exists; 403 for the terms; 422 for the body errors and a
 * blocked word. A body that is not a JSON object is 400 `invalid_input`.
 *
 * The edited text is sent to the text check again once the response is out.
 */
export async function PATCH(request: Request, { params }: Params) {
  return withMobileErrors('games/shared/[id]/comments/[commentId]', async () => {
    const auth = await authorizeMobileRequest(request, { rateLimit: RATE_LIMITS.editGameComment });
    if (!auth.ok) return auth.response;
    if (!(await userHasProfile(auth.user.id))) return mobileError('profileRequired', 403);

    const body = await readJsonBody(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return mobileError('invalid_input', 400);
    }
    const fields = body as Partial<Record<keyof MobileGameCommentEditRequest, unknown>>;

    const { id, commentId } = await params;
    if (!UUID_RE.test(id) || !UUID_RE.test(commentId)) return mobileError('notFound', 404);

    const result = await editGameCommentForUser(auth.user.id, commentId, fields.body, {
      gameId: id,
    });
    if (!result.ok) return refusal(result);

    after(() => checkGameCommentTextNow(commentId));
    return mobileJson({ success: true });
  });
}

/**
 * The signed-in member's deletion of their own comment (a soft delete:
 * replies under it stay, and the thread shows it as deleted): 200
 * `{ success: true }`, 404 `notFound` as for an edit. The web's delete
 * guard and rate limit; not gated on the terms.
 */
export async function DELETE(request: Request, { params }: Params) {
  return withMobileErrors('games/shared/[id]/comments/[commentId]', async () => {
    const auth = await authorizeMobileRequest(request, {
      rateLimit: RATE_LIMITS.createGameComment,
    });
    if (!auth.ok) return auth.response;
    if (!(await userHasProfile(auth.user.id))) return mobileError('profileRequired', 403);

    const { id, commentId } = await params;
    if (!UUID_RE.test(id) || !UUID_RE.test(commentId)) return mobileError('notFound', 404);

    const result = await deleteGameCommentForUser(auth.user.id, commentId, { gameId: id });
    return result.ok ? mobileJson({ success: true }) : refusal(result);
  });
}

export const OPTIONS = mobilePreflight;
