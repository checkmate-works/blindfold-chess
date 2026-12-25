import { topicCommentRoutes } from '@/lib/mobile-api/topic-comment-routes';

import { resolveAnnouncementTopic } from '../resolve-topic';

export const dynamic = 'force-dynamic';

const routes = topicCommentRoutes(
  'announcements/[slug]/comments/[commentId]',
  resolveAnnouncementTopic
);

export const PATCH = routes.PATCH;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
