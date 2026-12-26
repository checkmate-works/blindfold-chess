import { resolveProblemTopic } from '@/lib/mobile-api/problem-comments';
import { topicCommentRoutes } from '@/lib/mobile-api/topic-comment-routes';

export const dynamic = 'force-dynamic';

const routes = topicCommentRoutes(
  'puzzles/[id]/comments/[commentId]',
  resolveProblemTopic('puzzle')
);

export const PATCH = routes.PATCH;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
