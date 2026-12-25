import { topicCommentLikeRoutes } from '@/lib/mobile-api/topic-comment-routes';

import { resolveChunkTopic } from '../../resolve-topic';

export const dynamic = 'force-dynamic';

const routes = topicCommentLikeRoutes('chunks/[slug]/comments/[commentId]/like', resolveChunkTopic);

export const POST = routes.POST;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
