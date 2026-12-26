import { readLikeableFeedItem, setMobileFeedItemLike } from '@/lib/mobile-api/feed';
import { likeRoutes } from '@/lib/mobile-api/likes';

export const dynamic = 'force-dynamic';

/**
 * The signed-in member's like on an item of the home timeline.
 *
 * Only a leaderboard rank update and an arrival are liked here, by the feed
 * row's id: that row is what their like is keyed on, and they have no page of
 * their own to like them from. Every other kind points at a post, a game, a
 * chunk, a problem or an article, whose like belongs to that content and has
 * its own route.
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
