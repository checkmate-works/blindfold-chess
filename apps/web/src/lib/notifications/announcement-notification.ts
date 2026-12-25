import { and, eq, sql } from 'drizzle-orm';
import 'server-only';

import { captureError } from '@/lib/sentry/capture-error';

import { announcements, db, notifications, profiles } from '../db';
import { isLiveProfile } from '../db/profile-select';

/**
 * Whether members already got the unread mark for this announcement.
 *
 * The answer is per announcement (slug), not per language version: a
 * notification row points at the one version it was sent from, and any version
 * of the slug counts. Judged per version, adding and publishing a translation
 * would turn an announcement members have already read unread again.
 *
 * Notifications are deleted after 90 days, so an announcement older than that
 * reads as "not sent" again. That is why the admin form leaves its checkbox
 * off for an announcement that is already published: with it on, saving an old
 * announcement would mark it unread for every member.
 */
export async function hasAnnouncementNotification(slug: string): Promise<boolean> {
  const [existing] = await db
    .select({ id: notifications.id })
    .from(notifications)
    .innerJoin(announcements, eq(announcements.id, notifications.targetId))
    .where(and(eq(notifications.type, 'announcement'), eq(announcements.slug, slug)))
    .limit(1);

  return !!existing;
}

/**
 * Give every member whose account is in use (neither deleted nor banned) an
 * unread notification for the announcement.
 *
 * One `INSERT ... SELECT`, so either every member gets the row or none does.
 * Publishing sends by default, and there are over 1,500 members (December
 * 2026): one insert per member, each with its own duplicate check, was about
 * 3,000 queries still running after the response was sent, where a serverless
 * function can be stopped, leaving only some of the members notified with
 * nothing to show for it.
 *
 * It goes around `createNotification` because that function's block and mute
 * checks have nothing to act on here: an announcement has no actor and cannot
 * be muted. Sending twice is prevented by the caller, through
 * {@link hasAnnouncementNotification}.
 *
 * A failure is reported and not thrown: the announcement itself is already
 * saved by then. No row was written, so the admin form still shows it as not
 * sent, and the checkbox there sends it again.
 */
export async function notifyAllUsersOfAnnouncement(
  announcementId: string,
  slug: string,
  title: string
): Promise<void> {
  try {
    // Column names are bare: PostgreSQL rejects a table-qualified name in an
    // INSERT column list, which is how Drizzle would render the column objects.
    await db.execute(sql`
      INSERT INTO ${notifications} (user_id, type, target_type, target_id, metadata)
      SELECT ${profiles.id}, 'announcement', 'announcement', ${announcementId}::uuid,
        ${JSON.stringify({ slug, title })}::jsonb
      FROM ${profiles}
      WHERE ${isLiveProfile()}
    `);
  } catch (error) {
    captureError(error, 'Failed to notify members of an announcement', {
      extra: { announcementId, slug },
    });
  }
}
