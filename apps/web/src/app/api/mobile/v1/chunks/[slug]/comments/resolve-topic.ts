import { supportedLocaleOrDefault } from '@/i18n/supported-locale';

import { chunkWritableTopic } from '@/lib/mobile-api/chunk-writes';
import type { ResolveMobileTopic } from '@/lib/mobile-api/topic-comment-routes';

/**
 * The comment thread of the chunk a request names, or `null` when the app
 * does not show that chunk to the member (the chunk's own page answers "not
 * found" for the same ones).
 */
export const resolveChunkTopic: ResolveMobileTopic<{ slug: string }> = (
  request,
  { slug },
  viewerId
) => {
  const locale = supportedLocaleOrDefault(new URL(request.url).searchParams.get('locale'));
  return chunkWritableTopic(viewerId, locale, slug);
};
