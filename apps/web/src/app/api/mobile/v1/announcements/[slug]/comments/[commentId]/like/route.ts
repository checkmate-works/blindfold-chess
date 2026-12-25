import { topicCommentLikeRoutes } from '@/lib/mobile-api/topic-comment-routes';

import { resolveAnnouncementTopic } from '../../resolve-topic';

export const dynamic = 'force-dynamic';

const routes = topicCommentLikeRoutes(
  'announcements/[slug]/comments/[commentId]/like',
  resolveAnnouncementTopic
);

export const POST = routes.POST;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
