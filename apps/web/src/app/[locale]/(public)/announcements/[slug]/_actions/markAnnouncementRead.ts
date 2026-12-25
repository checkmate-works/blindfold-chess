'use server';

import { getOptionalUser } from '@/lib/auth';
import { markAnnouncementRead } from '@/lib/notifications/announcement-read';

/**
 * Mark the announcement `slug` read for the signed-in viewer; does nothing for
 * anyone else. Calling it again changes nothing.
 */
export async function markAnnouncementAsRead(slug: string): Promise<void> {
  // This action is callable directly over the network, so `slug` can be
  // anything despite its type.
  if (typeof slug !== 'string' || slug.length === 0) return;

  const user = await getOptionalUser();
  if (!user) return;

  await markAnnouncementRead(user.id, slug);
}
