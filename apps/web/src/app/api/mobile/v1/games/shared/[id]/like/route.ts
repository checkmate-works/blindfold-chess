import { likeRoutes } from '@/lib/mobile-api/likes';
import { isMobileSharedGameShown, setMobileSharedGameLike } from '@/lib/mobile-api/shared-games';

export const dynamic = 'force-dynamic';

/**
 * The signed-in member's like on a published game. Only a game the member may
 * be shown can be liked: any other is 404 `notFound`, the same answer the
 * game's page gives.
 */
const routes = likeRoutes<{ id: string }>(
  'games/shared/[id]/like',
  async ({ userId, params: { id }, liked }) =>
    (await isMobileSharedGameShown(userId, id))
      ? setMobileSharedGameLike(userId, id, liked)
      : { error: 'notFound' }
);

export const POST = routes.POST;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
