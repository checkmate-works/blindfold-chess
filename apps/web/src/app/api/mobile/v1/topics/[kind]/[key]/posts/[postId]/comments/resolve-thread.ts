import { supportedLocaleOrDefault } from '@/i18n/supported-locale';

import type { ResolveMobileTopic } from '@/lib/mobile-api/topic-comment-routes';
import { topicPostThread } from '@/lib/mobile-api/topic-post-write';
import { isMobileTopicPostShown, resolveMobilePostTopic } from '@/lib/mobile-api/topic-posts';

/**
 * The thread under the post a request names, or `null` when the topic does
 * not exist or the post is not one its page would show the member: the
 * replies under a post are read and written only where the post is shown.
 */
export const resolvePostThread: ResolveMobileTopic<{
  kind: string;
  key: string;
  postId: string;
}> = async (request, { kind, key, postId }, viewerId) => {
  const topic = await resolveMobilePostTopic(kind, key);
  if (!topic || !(await isMobileTopicPostShown(viewerId, topic, postId))) return null;
  const locale = supportedLocaleOrDefault(new URL(request.url).searchParams.get('locale'));
  return topicPostThread(topic, locale, postId);
};
