import { type SQL, and, eq, exists, inArray, ne, or, sql } from 'drizzle-orm';
import 'server-only';

import { announcements, db, notifications } from '@/lib/db';
import { publishedAnnouncement } from '@/lib/db/announcements-visibility';

/**
 * Which announcements a member has not read yet (お知らせの未読).
 *
 * @design The notification row is the read record
 * An announcement is unread for a member while they hold an unread
 * `announcement` notification for it. Such a row exists only once an admin has
 * saved the announcement as published with "Show as unread in members'
 * notifications" checked, when publishing it or in a later edit. Until then a
 * published announcement is listed but not marked unread. A separate table of
 * read announcements was considered and not taken: it needs a schema change,
 * and it would show every announcement as unread to a member who signs up
 * after they were published. The rows already there carry the same fact.
 *
 * @design Unread is per announcement (slug), not per language
 * An announcement has one `announcements` row per language, and the
 * notification's `target_id` is the row of whichever language it was sent
 * from. The reader may be shown another language's row, so every function here
 * goes through the slug: a notification sent from the English row marks the
 * announcement unread for a Japanese reader, and opening it in any language
 * reads it.
 *
 * What counts as unread is limited to announcements that are still listed;
 * the reason is on {@link announcementStillListed}.
 */

/**
 * SQL: the notification is not about an announcement, or its announcement is
 * still published.
 *
 * The announcements tab lists published announcements only. Without this
 * condition, the unread notification of one that was unpublished or deleted
 * would hold a number on the header bell with nothing to open that clears it.
 * The mobile app has always counted this way.
 *
 * Members-only announcements count: every holder of a notification is a
 * member and can open them.
 */
export function announcementStillListed(): SQL {
  return or(
    ne(notifications.type, 'announcement'),
    exists(
      db
        .select({ one: sql`1` })
        .from(announcements)
        .where(and(eq(announcements.id, notifications.targetId), publishedAnnouncement()))
    )
  ) as SQL;
}

/** The unread announcement notifications of `userId`, joined to a published announcement. */
function unreadPublished(userId: string): SQL {
  return and(
    eq(notifications.userId, userId),
    eq(notifications.type, 'announcement'),
    eq(notifications.isRead, false),
    publishedAnnouncement()
  ) as SQL;
}

/** Slugs of the published announcements `userId` has been notified of and not read. */
export async function getUnreadAnnouncementSlugs(userId: string): Promise<ReadonlySet<string>> {
  const rows = await db
    .selectDistinct({ slug: announcements.slug })
    .from(notifications)
    .innerJoin(announcements, eq(announcements.id, notifications.targetId))
    .where(unreadPublished(userId));

  return new Set(rows.map((row) => row.slug));
}

/** Whether `userId` has been notified of the published announcement `slug` and not read it. */
export async function hasUnreadAnnouncement(userId: string, slug: string): Promise<boolean> {
  const rows = await db
    .select({ id: notifications.id })
    .from(notifications)
    .innerJoin(announcements, eq(announcements.id, notifications.targetId))
    .where(and(unreadPublished(userId), eq(announcements.slug, slug)))
    .limit(1);

  return rows.length > 0;
}

/**
 * Mark the announcement `slug` read for `userId`, whichever language's row the
 * notification points at.
 *
 * Whether the announcement is still published does not matter here: one
 * unpublished between the page being served and this call was still read, and
 * should not come back unread if it is published again.
 */
export async function markAnnouncementRead(userId: string, slug: string): Promise<void> {
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.type, 'announcement'),
        eq(notifications.isRead, false),
        inArray(
          notifications.targetId,
          db
            .select({ id: announcements.id })
            .from(announcements)
            .where(eq(announcements.slug, slug))
        )
      )
    );
}
