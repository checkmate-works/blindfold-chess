import { readLikeableFeedItem, setMobileFeedItemLike } from '@/lib/mobile-api/feed';
import { authorizeLiker, likeToggleResponse } from '@/lib/mobile-api/likes';
import { mobileError, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/**
 * Sets the signed-in member's like on an item of the home timeline to `liked`
 * and answers `{ liked, likeCount }`.
 *
 * Only a leaderboard rank update and an arrival are liked here, by the feed
 * row's id: that row is what their like is keyed on, and they have no page of
 * their own to like them from. Every other kind points at a post, a game, a
 * chunk, a problem or an article, whose like belongs to that content and has
 * its own route.
 *
 * POST and DELETE set a state rather than toggle it, so a request sent again
 * after a lost answer cannot turn the like the other way.
 *
 * The guard is the web's like guard (`authorizeLiker`: 401 signed out, 403
 * `banned` / `profileRequired`, 429 past the like rate limit). An item the
 * timeline would not show the member, one of another kind and an id that is
 * none are all 404 `notFound`, so the answer does not tell a hidden item from
 * a missing one.
 */
async function setLike(request: Request, { params }: Params, liked: boolean) {
  return withMobileErrors('feed/[id]/like', async () => {
    const liker = await authorizeLiker(request);
    if (!liker.ok) return liker.response;
    const { id } = await params;
    const item = await readLikeableFeedItem(liker.userId, id);
    if (!item) return mobileError('notFound', 404);
    return likeToggleResponse(await setMobileFeedItemLike(liker.userId, item, liked));
  });
}

/** Likes the item; liking one already liked changes nothing. */
export function POST(request: Request, context: Params) {
  return setLike(request, context, true);
}

/** Takes the like back; unliking an item not liked changes nothing. */
export function DELETE(request: Request, context: Params) {
  return setLike(request, context, false);
}

export const OPTIONS = mobilePreflight;
