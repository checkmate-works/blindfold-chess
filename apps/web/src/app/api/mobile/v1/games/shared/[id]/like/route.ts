import { authorizeLiker, likeToggleResponse } from '@/lib/mobile-api/likes';
import { mobileError, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { isMobileSharedGameShown, setMobileSharedGameLike } from '@/lib/mobile-api/shared-games';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/**
 * Sets the signed-in member's like on a published game to `liked` and
 * answers `{ liked, likeCount }`. The guard is the web's like guard
 * (`authorizeLiker`: 401 signed out, 403 `banned` / `profileRequired`, 429
 * past the like rate limit). Only a game the member may be shown can be
 * liked: any other is 404 `notFound`, the same answer the game's page gives.
 */
async function setLike(request: Request, { params }: Params, liked: boolean) {
  return withMobileErrors('games/shared/[id]/like', async () => {
    const liker = await authorizeLiker(request);
    if (!liker.ok) return liker.response;
    const { id } = await params;
    if (!(await isMobileSharedGameShown(liker.userId, id))) return mobileError('notFound', 404);
    return likeToggleResponse(await setMobileSharedGameLike(liker.userId, id, liked));
  });
}

/** Likes the game; liking a game already liked changes nothing. */
export function POST(request: Request, context: Params) {
  return setLike(request, context, true);
}

/** Takes the like back; unliking a game not liked changes nothing. */
export function DELETE(request: Request, context: Params) {
  return setLike(request, context, false);
}

export const OPTIONS = mobilePreflight;
