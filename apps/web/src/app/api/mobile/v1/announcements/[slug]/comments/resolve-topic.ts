import { supportedLocaleOrDefault } from '@/i18n/supported-locale';

import { announcementWritableTopic } from '@/lib/mobile-api/announcement-comments';
import { getMobileAnnouncementVariantId } from '@/lib/mobile-api/announcements';
import type { ResolveMobileTopic } from '@/lib/mobile-api/topic-comment-routes';

/**
 * The comment thread of the announcement a request names, or `null` when
 * the app does not show that announcement in the request's language (the
 * announcement's own page answers "not found" for the same slugs).
 */
export const resolveAnnouncementTopic: ResolveMobileTopic<{ slug: string }> = async (
  request,
  { slug },
  viewerId
) => {
  const locale = supportedLocaleOrDefault(new URL(request.url).searchParams.get('locale'));
  if (!(await getMobileAnnouncementVariantId(slug, locale))) return null;
  return announcementWritableTopic(viewerId, locale, slug);
};
