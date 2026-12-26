import { setMobileChunkLike } from '@/lib/mobile-api/chunks';
import { likeRoutes } from '@/lib/mobile-api/likes';

export const dynamic = 'force-dynamic';

/** The member's like on the chunk; 404 `notFound` for one the app does not show them. */
const routes = likeRoutes<{ slug: string }>(
  'chunks/[slug]/like',
  ({ userId, params: { slug }, liked }) => setMobileChunkLike(userId, slug, liked)
);

export const POST = routes.POST;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
