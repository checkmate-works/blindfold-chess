import { resolveProblemTopic } from '@/lib/mobile-api/problem-comments';
import { topicCommentRoutes } from '@/lib/mobile-api/topic-comment-routes';

export const dynamic = 'force-dynamic';

const routes = topicCommentRoutes(
  'position-memory/[id]/comments/[commentId]',
  resolveProblemTopic('memory')
);

export const PATCH = routes.PATCH;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
