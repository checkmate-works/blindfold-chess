import { topicCommentLikeRoutes } from '@/lib/mobile-api/topic-comment-routes';

import { resolvePostThread } from '../../resolve-thread';

export const dynamic = 'force-dynamic';

const routes = topicCommentLikeRoutes(
  'topics/[kind]/[key]/posts/[postId]/comments/[commentId]/like',
  resolvePostThread
);

export const POST = routes.POST;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
