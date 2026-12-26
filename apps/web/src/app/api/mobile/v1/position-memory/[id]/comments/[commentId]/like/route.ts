import { resolveProblemTopic } from '@/lib/mobile-api/problem-comments';
import { topicCommentLikeRoutes } from '@/lib/mobile-api/topic-comment-routes';

export const dynamic = 'force-dynamic';

const routes = topicCommentLikeRoutes(
  'position-memory/[id]/comments/[commentId]/like',
  resolveProblemTopic('memory')
);

export const POST = routes.POST;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
