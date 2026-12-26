import { likeRoutes } from '@/lib/mobile-api/likes';
import { setMobileTopicPostLike } from '@/lib/mobile-api/topic-post-write';
import { resolveMobilePostTopic } from '@/lib/mobile-api/topic-posts';

export const dynamic = 'force-dynamic';

/** The member's like on a post; 404 `notFound` for one its page would not show them. */
const routes = likeRoutes<{ kind: string; key: string; postId: string }>(
  'topics/[kind]/[key]/posts/[postId]/like',
  async ({ userId, params: { kind, key, postId }, liked }) => {
    const topic = await resolveMobilePostTopic(kind, key);
    return topic ? setMobileTopicPostLike(userId, topic, postId, liked) : { error: 'notFound' };
  }
);

export const POST = routes.POST;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
