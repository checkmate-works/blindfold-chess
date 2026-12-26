import { readLikeableFeedItem, setMobileFeedItemLike } from '@/lib/mobile-api/feed';
import { likeRoutes } from '@/lib/mobile-api/likes';

export const dynamic = 'force-dynamic';

/**
 * The signed-in member's like on an item of the home timeline.
 *
 * A leaderboard rank update and an arrival are liked here, by the feed row's
 * id, because that row is what their like is keyed on and they have no page of
 * their own. So is a problem, although the like is the problem's own: the
 * routes of its page toggle, and a heart in a list has to name the state it
 * wants. Every other kind points at a post, a game, a chunk or an article,
 * whose own route already takes the state.
 *
 * An item the timeline would not show the member, one of another kind and an
 * id that is none are all 404 `notFound`, so the answer does not tell a
 * hidden item from a missing one.
 */
const routes = likeRoutes<{ id: string }>(
  'feed/[id]/like',
  async ({ userId, params: { id }, liked }) => {
    const item = await readLikeableFeedItem(userId, id);
    return item ? setMobileFeedItemLike(userId, item, liked) : { error: 'notFound' };
  }
);

export const POST = routes.POST;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
