// Per-domain schema slice — the admin panel's notification inbox and the
// emails sent from it.
import { sql } from 'drizzle-orm';
import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import type { AdminNotificationUrgency } from '@/lib/admin-notifications/kinds';

import { createdAtOnly } from './columns';

/**
 * Admin Notifications (管理者通知) — the inbox of the admin panel: one row
 * per thing a moderator should hear about (a reported target, a block, a
 * flagged avatar, a budget notice, a new supporter, a comment on an
 * announcement).
 *
 * @design One inbox, and email as one delivery on top of it
 *
 * Before this table each kind of notice had its own wiring: the sidebar
 * counted open reports, a digest email counted reports and blocks with its
 * own bookkeeping, flagged content showed only on the dashboard, the text
 * check's budget had an email of its own. Every new kind meant touching the
 * sidebar or writing another delivery. Now a kind is one entry in
 * `ADMIN_NOTIFICATION_KINDS` (`@/lib/admin-notifications/kinds`) and one
 * call to `notifyAdmins` where it happens; the bell, the inbox page and the
 * emails read this table and never ask what kind a row is.
 *
 * Email stays, because the inbox is seen only when someone opens the admin
 * panel and the terms promise that a report is reviewed within 24 hours:
 * something has to reach a moderator who is not looking. But it is a
 * delivery of this table's rows (`emailed_at`, `reminded_at`), not a second
 * source of notices. There is no mobile push.
 *
 * @design Not the members' `notifications` table
 *
 * That table is addressed to one member, read by members through their own
 * screens and API, grouped, and muted per type. A row here is addressed to
 * nobody in particular, must never be readable by a member, and has delivery
 * state the members' table has no use for.
 *
 * @design Read state is shared by all admins
 *
 * `read_at` is one column, not a row per admin. There is in practice one
 * moderator, and for two the useful question is "has someone looked at
 * this", which a per-admin state would answer worse.
 *
 * @design Read and resolved are different things
 *
 * `read_at` means a moderator has seen the row; the bell counts rows without
 * it. `resolved_at` means the work the row stands for is finished, and only
 * the code that finishes it writes it (`resolveAdminNotification`), marking
 * the row read at the same time. A kind with no such end
 * (`resolution: 'none'`) is written already resolved. The two are apart so
 * that "mark all read" cannot silence the 12-hour reminder for a report
 * nobody has decided, and so that a reported target gets a new row when it
 * is reported again after being resolved but not while it is still open:
 * the unique index on `dedupe_key` covers unresolved rows only.
 *
 * @design Counts, kinds and links only
 *
 * A row holds its kind and, where the link needs one, the polymorphic
 * target the admin page is keyed by (`target_type` + `target_id`, as in
 * `content_reports` and `moderation_actions`). It never holds reported
 * content, a reporter, who blocked whom, or a username: those may be
 * objectionable or personal, and every copy is one more place that evidence
 * erasure and account purge would have to reach. A block's row therefore has
 * no target at all, and the moderator reads the details behind the admin
 * gate, on the page the row links to. The emails built from these rows carry
 * the same and no more. Rows that were read are deleted 90 days later
 * (`pruneAdminNotifications`), so a target id does not stay here for good.
 *
 * @design Server-side only
 *
 * Read and written only by server-side Drizzle. RLS + FORCE with no
 * policies, and grants revoked from `authenticated` / `anon`
 * (`drizzle/supabase/rls_policies.sql`), as for `content_reports`.
 */
export const adminNotifications = pgTable(
  'admin_notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** A key of `ADMIN_NOTIFICATION_KINDS`; varchar so a new kind needs no migration. */
    kind: varchar('kind', { length: 50 }).notNull(),
    /**
     * Copied from the kind's definition when the row is written, so the
     * emails select by an indexed column and a row keeps the urgency it was
     * written with if the definition changes later.
     */
    urgency: varchar('urgency', { length: 20 }).$type<AdminNotificationUrgency>().notNull(),
    /**
     * Identifies the open work of a `tracked` kind (`report:<type>:<id>`);
     * null for kinds where every event is its own row.
     */
    dedupeKey: text('dedupe_key'),
    targetType: varchar('target_type', { length: 50 }),
    targetId: uuid('target_id'),
    readAt: timestamp('read_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    /** When an email first counted this row. */
    emailedAt: timestamp('emailed_at', { withTimezone: true }),
    /** When the one reminder for a row still unresolved after 12 hours was sent. */
    remindedAt: timestamp('reminded_at', { withTimezone: true }),
    ...createdAtOnly,
  },
  (table) => [
    uniqueIndex('uq_admin_notifications_open_dedupe')
      .on(table.dedupeKey)
      .where(sql`${table.resolvedAt} IS NULL`),
    index('idx_admin_notifications_unread')
      .on(table.createdAt)
      .where(sql`${table.readAt} IS NULL`),
    index('idx_admin_notifications_unmailed')
      .on(table.urgency, table.createdAt)
      .where(sql`${table.emailedAt} IS NULL`),
    index('idx_admin_notifications_created').on(table.createdAt),
    check('admin_notifications_chk_urgency', sql`${table.urgency} IN ('action', 'info')`),
  ]
);

export type AdminNotification = typeof adminNotifications.$inferSelect;
export type NewAdminNotification = typeof adminNotifications.$inferInsert;

/**
 * Admin Notification Deliveries — one row per email built from
 * `admin_notifications`, written before the email is sent.
 *
 * @design The exact email is stored before sending
 *
 * `payload` is the request handed to Resend (`from`, `to`, `subject`,
 * `html`), and the row's id is the Resend idempotency key. A send that fails,
 * or that succeeds while the completing transaction does not, leaves the row
 * pending (`sent_at IS NULL`), and the next run sends that same payload under
 * that same key: Resend refuses a reused key with a different body, so a
 * retry has to be byte for byte the first attempt, which rebuilding the
 * email from the table an hour later would not be. `notification_ids` and
 * `reminder_ids` are the rows to stamp `emailed_at` / `reminded_at` once the
 * email is accepted. At most one delivery per `digest` is pending at a time
 * (the partial unique index), so notifications written while one is pending
 * wait for the next.
 *
 * `digest` is `action` (hourly, the kinds that need a decision) or `info`
 * (daily, the rest).
 */
export const adminNotificationDeliveries = pgTable(
  'admin_notification_deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    digest: varchar('digest', { length: 20 }).$type<AdminNotificationUrgency>().notNull(),
    payload: jsonb('payload')
      .$type<{ from: string; to: string; subject: string; html: string }>()
      .notNull(),
    notificationIds: jsonb('notification_ids').$type<string[]>().notNull(),
    reminderIds: jsonb('reminder_ids').$type<string[]>().notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    ...createdAtOnly,
  },
  (table) => [
    uniqueIndex('uq_admin_notification_deliveries_pending')
      .on(table.digest)
      .where(sql`${table.sentAt} IS NULL`),
    index('idx_admin_notification_deliveries_digest_created').on(table.digest, table.createdAt),
    check('admin_notification_deliveries_chk_digest', sql`${table.digest} IN ('action', 'info')`),
  ]
);

export type AdminNotificationDelivery = typeof adminNotificationDeliveries.$inferSelect;
