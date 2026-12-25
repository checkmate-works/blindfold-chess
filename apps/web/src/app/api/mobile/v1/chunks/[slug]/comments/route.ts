import { topicCommentsRoutes } from '@/lib/mobile-api/topic-comment-routes';

import { resolveChunkTopic } from './resolve-topic';

export const dynamic = 'force-dynamic';

const routes = topicCommentsRoutes('chunks/[slug]/comments', resolveChunkTopic);

export const GET = routes.GET;
export const POST = routes.POST;
export const OPTIONS = routes.OPTIONS;
