/**
 * Reading the admin inbox and marking it read. Every caller is an admin page
 * or an admin Server Action that has already checked for an admin; nothing
 * here checks again.
 */
import { and, count, desc, eq, isNotNull, isNull, lt, lte, sql } from 'drizzle-orm';
import 'server-only';

import { adminNotificationDeliveries, adminNotifications, db } from '@/lib/db';

export type AdminInboxFilter = 'unread' | 'all';

export type AdminInboxRow = {
  id: string;
  kind: string;
  targetType: string | null;
  targetId: string | null;
  createdAt: Date;
  readAt: Date | null;
  resolvedAt: Date | null;
};

/** How many notifications nobody has read; the number on the bell. */
export async function countUnreadAdminNotifications(): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(adminNotifications)
    .where(isNull(adminNotifications.readAt));
  return row?.value ?? 0;
}

/** One page of the inbox, newest first. */
export async function listAdminNotifications(params: {
  filter: AdminInboxFilter;
  page: number;
  pageSize: number;
}): Promise<{ rows: AdminInboxRow[]; totalCount: number }> {
  const where = params.filter === 'unread' ? isNull(adminNotifications.readAt) : undefined;
  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: adminNotifications.id,
        kind: adminNotifications.kind,
        targetType: adminNotifications.targetType,
        targetId: adminNotifications.targetId,
        createdAt: adminNotifications.createdAt,
        readAt: adminNotifications.readAt,
        resolvedAt: adminNotifications.resolvedAt,
      })
      .from(adminNotifications)
      .where(where)
      .orderBy(desc(adminNotifications.createdAt), desc(adminNotifications.id))
      .limit(params.pageSize)
      .offset((Math.max(1, params.page) - 1) * params.pageSize),
    db.select({ value: count() }).from(adminNotifications).where(where),
  ]);
  return { rows, totalCount: total?.value ?? 0 };
}

/** Marks one notification read, for every admin. Reading twice changes nothing. */
export async function markAdminNotificationRead(id: string): Promise<void> {
  await db
    .update(adminNotifications)
    .set({ readAt: sql`now()` })
    .where(and(eq(adminNotifications.id, id), isNull(adminNotifications.readAt)));
}

/**
 * Marks read every notification written up to `until`, the time the page
 * listing them was rendered, so one that arrived after the moderator last
 * looked is not marked read unseen.
 */
export async function markAllAdminNotificationsRead(until: Date): Promise<void> {
  await db
    .update(adminNotifications)
    .set({ readAt: sql`now()` })
    .where(and(isNull(adminNotifications.readAt), lte(adminNotifications.createdAt, until)));
}

/**
 * Days a notification is kept after it was read, and a delivery after it was
 * sent. Long enough to look back over a quarter; bounded so that the target
 * ids on the rows, and the recipient address in a stored email, do not stay
 * for good.
 */
export const ADMIN_NOTIFICATION_RETENTION_DAYS = 90;

/**
 * Deletes notifications that were read (and are resolved) and deliveries
 * that were sent, more than {@link ADMIN_NOTIFICATION_RETENTION_DAYS} days
 * ago. An unread or unresolved notification and a pending delivery are never
 * deleted for being old: each still stands for something to do.
 */
export async function pruneAdminNotifications(now: Date = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - ADMIN_NOTIFICATION_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  await db
    .delete(adminNotifications)
    .where(and(lt(adminNotifications.readAt, cutoff), isNotNull(adminNotifications.resolvedAt)));
  await db
    .delete(adminNotificationDeliveries)
    .where(lt(adminNotificationDeliveries.sentAt, cutoff));
}
