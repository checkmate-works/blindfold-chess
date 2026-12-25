import { topicCommentsRoutes } from '@/lib/mobile-api/topic-comment-routes';

import { resolveAnnouncementTopic } from './resolve-topic';

export const dynamic = 'force-dynamic';

const routes = topicCommentsRoutes('announcements/[slug]/comments', resolveAnnouncementTopic);

export const GET = routes.GET;
export const POST = routes.POST;
export const OPTIONS = routes.OPTIONS;
