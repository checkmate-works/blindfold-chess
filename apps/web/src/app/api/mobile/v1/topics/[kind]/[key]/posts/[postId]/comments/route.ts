import { topicCommentsRoutes } from '@/lib/mobile-api/topic-comment-routes';

import { resolvePostThread } from './resolve-thread';

export const dynamic = 'force-dynamic';

const routes = topicCommentsRoutes(
  'topics/[kind]/[key]/posts/[postId]/comments',
  resolvePostThread
);

export const GET = routes.GET;
export const POST = routes.POST;
export const OPTIONS = routes.OPTIONS;
