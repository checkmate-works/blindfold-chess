import { topicCommentRoutes } from '@/lib/mobile-api/topic-comment-routes';

import { resolvePostThread } from '../resolve-thread';

export const dynamic = 'force-dynamic';

const routes = topicCommentRoutes(
  'topics/[kind]/[key]/posts/[postId]/comments/[commentId]',
  resolvePostThread
);

export const PATCH = routes.PATCH;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
