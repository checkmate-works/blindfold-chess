import type {
  MobileNotification,
  MobileNotificationPage,
} from '@blindfold-chess/features/mobile-api';
import { type SQL, and, count, desc, eq, inArray } from 'drizzle-orm';
import 'server-only';

import { announcements, db, notifications } from '@/lib/db';
import { publiclyVisibleAnnouncement } from '@/lib/db/announcements-visibility';
import { resolvePagination } from '@/lib/pagination';

import { getMobileAnnouncementTitles } from './announcements';

/**
 * In-app notifications (サイト内通知) as the app sees them.
 *
 * @description
 * The app lists only `announcement` notifications, the ones an admin sends
 * by publishing an announcement with "send notification" on. That is an
 * allow-list on purpose: every other type the web lists is started by
 * another user (a follow, a like, a reply, a fork, an edit request), and the
 * app shows another member only on a line that carries the reporting and
 * blocking App Store Guideline 1.2 asks for (a challenge leaderboard row, a
 * featured problem's author line); a notification from a member would be
 * another, unfiltered place. A type added to the web later stays off the app until it is added
 * here. `rank_grant` is left out because the app already
 * announces a new rank with its own rank-up sheet, and `achievement_granted`
 * and the AI-review results lead to pages the app does not have.
 *
 * Of those, only a notification whose announcement is still public and
 * published is shown or counted: a members-only announcement has no page in
 * the app, and one unpublished or deleted since would open onto "not found".
 * Counting a row the app cannot show would hold the bell's dot lit with
 * nothing to clear it.
 *
 * Marking read only ever touches these rows, never the web-only ones, so
 * the app does not silently clear what the player has yet to see on the web.
 */

const PAGE_SIZE = 20;

/** The app's rows of `userId`, joined to the announcement each opens. */
function appNotifications(userId: string, ...conditions: SQL[]): SQL | undefined {
  return and(
    eq(notifications.userId, userId),
    eq(notifications.type, 'announcement'),
    publiclyVisibleAnnouncement(),
    ...conditions
  );
}

async function countAppNotifications(where: SQL | undefined): Promise<number> {
  const [row] = await db
    .select({ count: count() })
    .from(notifications)
    .innerJoin(announcements, eq(announcements.id, notifications.targetId))
    .where(where);
  return row?.count ?? 0;
}

/** How many of the app's notifications `userId` has not read. */
export function getMobileUnreadNotificationCount(userId: string): Promise<number> {
  return countAppNotifications(appNotifications(userId, eq(notifications.isRead, false)));
}

/**
 * One page of the app's notifications, newest first, each titled in
 * `locale` where the announcement has that translation (the announcement
 * list's rule), else with the title it was sent under.
 */
export async function listMobileNotifications(
  userId: string,
  locale: string,
  page: number
): Promise<MobileNotificationPage> {
  const [total, unreadCount] = await Promise.all([
    countAppNotifications(appNotifications(userId)),
    getMobileUnreadNotificationCount(userId),
  ]);
  const { currentPage, totalPages, offset } = resolvePagination(page, total, PAGE_SIZE);
  const rows = await db
    .select({
      id: notifications.id,
      slug: announcements.slug,
      title: announcements.title,
      createdAt: notifications.createdAt,
      isRead: notifications.isRead,
    })
    .from(notifications)
    .innerJoin(announcements, eq(announcements.id, notifications.targetId))
    .where(appNotifications(userId))
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(PAGE_SIZE)
    .offset(offset);
  const titles = await getMobileAnnouncementTitles(
    rows.map((row) => row.slug),
    locale
  );
  const items = rows.map((row): MobileNotification => ({
    id: row.id,
    kind: 'announcement',
    slug: row.slug,
    title: titles.get(row.slug) ?? row.title,
    createdAt: row.createdAt.toISOString(),
    read: row.isRead,
  }));
  return { items, page: currentPage, totalPages: Math.max(1, totalPages), unreadCount };
}

/**
 * Marks read `userId`'s notifications of the announcement `slug` (any of its
 * locale variants), or with `'all'` every notification the app shows them.
 *
 * The app calls this with the slug when the announcement is opened, from a
 * notification or from the announcement list alike, so a notice already read
 * through home does not wait in the bell.
 */
export async function markMobileNotificationsRead(
  userId: string,
  which: { slug: string } | 'all'
): Promise<void> {
  const targets = db
    .select({ id: announcements.id })
    .from(announcements)
    .where(which === 'all' ? publiclyVisibleAnnouncement() : eq(announcements.slug, which.slug));
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(
      and(
        eq(notifications.userId, userId),
        eq(notifications.type, 'announcement'),
        eq(notifications.isRead, false),
        inArray(notifications.targetId, targets)
      )
    );
}
