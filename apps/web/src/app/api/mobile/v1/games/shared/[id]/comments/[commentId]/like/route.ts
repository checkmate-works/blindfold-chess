import { setGameCommentLikeForUser } from '@/lib/games/game-comment-writes';
import { authorizeLiker, likeToggleResponse } from '@/lib/mobile-api/likes';
import { mobileError, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { UUID_RE } from '@/lib/validations/uuid';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string; commentId: string }> };

/**
 * Sets the signed-in member's like on the comment `commentId` of the game
 * `id` to `liked` and answers `{ liked, likeCount }` (`MobileLikeState`).
 * The guard is the web's like guard (`authorizeLiker`: 401 signed out, 403
 * `banned` / `profileRequired`, 429 past the like rate limit). Only a live
 * comment on that game, while the game is public, can be liked
 * (`setGameCommentLikeForUser`); any other is 404 `notFound`. A block
 * between the member and the comment's author is 403.
 */
async function setLike(request: Request, { params }: Params, liked: boolean) {
  return withMobileErrors('games/shared/[id]/comments/[commentId]/like', async () => {
    const liker = await authorizeLiker(request);
    if (!liker.ok) return liker.response;
    const { id, commentId } = await params;
    if (!UUID_RE.test(id) || !UUID_RE.test(commentId)) return mobileError('notFound', 404);
    return likeToggleResponse(await setGameCommentLikeForUser(liker.userId, id, commentId, liked));
  });
}

/** Likes the comment; liking a comment already liked changes nothing. */
export function POST(request: Request, context: Params) {
  return setLike(request, context, true);
}

/** Takes the like back; unliking a comment not liked changes nothing. */
export function DELETE(request: Request, context: Params) {
  return setLike(request, context, false);
}

export const OPTIONS = mobilePreflight;
