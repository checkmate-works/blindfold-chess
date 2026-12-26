import { resolveProblemTopic } from '@/lib/mobile-api/problem-comments';
import { topicCommentsRoutes } from '@/lib/mobile-api/topic-comment-routes';

export const dynamic = 'force-dynamic';

const routes = topicCommentsRoutes('position-memory/[id]/comments', resolveProblemTopic('memory'));

export const GET = routes.GET;
export const POST = routes.POST;
export const OPTIONS = routes.OPTIONS;
