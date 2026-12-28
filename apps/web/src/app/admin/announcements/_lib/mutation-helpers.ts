import {
  hasAnnouncementNotification,
  notifyAllUsersOfAnnouncement,
} from '@/lib/notifications/announcement-notification';

import type { AnnouncementEditData, AnnouncementMutationData } from './types';

/**
 * Map an announcement payload onto the column values shared by both
 * `createAnnouncement` (INSERT) and `updateAnnouncement` (UPDATE). Each caller
 * adds the fields that differ between the two (`status`/`visibility`
 * defaulting on create; `showAsBanner`/`updatedAt` on update).
 *
 * Keeping the column list in one place ensures the two paths stay in lockstep
 * when fields are added or removed from the `announcements` table.
 */
export function buildAnnouncementMutationValues(
  data: AnnouncementEditData & Pick<AnnouncementMutationData, 'pinnedAt' | 'publishedAt'>
) {
  return {
    slug: data.slug,
    title: data.title,
    content: data.content,
    locale: data.locale,
    pinnedAt: data.pinnedAt ? new Date(data.pinnedAt) : null,
    publishedAt: data.publishedAt ? new Date(data.publishedAt) : null,
  };
}

/**
 * Mark a published announcement unread for every member when the admin opted
 * in, at most once per announcement (slug): `hasAnnouncementNotification`
 * counts a send from any language version, so neither saving again nor
 * publishing a translation marks it unread a second time.
 */
export async function maybeNotifyAnnouncement(
  id: string,
  data: { slug: string; title: string; status: string; sendNotification?: boolean }
): Promise<void> {
  if (!data.sendNotification || data.status !== 'published') return;
  const alreadySent = await hasAnnouncementNotification(data.slug);
  if (alreadySent) return;
  await notifyAllUsersOfAnnouncement(id, data.slug, data.title);
}
