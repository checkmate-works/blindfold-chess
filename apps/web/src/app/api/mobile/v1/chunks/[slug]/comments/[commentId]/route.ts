import { topicCommentRoutes } from '@/lib/mobile-api/topic-comment-routes';

import { resolveChunkTopic } from '../resolve-topic';

export const dynamic = 'force-dynamic';

const routes = topicCommentRoutes('chunks/[slug]/comments/[commentId]', resolveChunkTopic);

export const PATCH = routes.PATCH;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
