/**
 * Emailing the admin inbox (管理者通知のメール配送) — the one place that
 * turns rows of `admin_notifications` into email.
 *
 * @description
 * Run hourly by `/api/cron/deliver-admin-notifications`. Two emails are
 * built from the inbox, to `MODERATION_NOTIFY_EMAIL` (falling back to
 * `CONTACT_TO_EMAIL`) from `CONTACT_FROM_EMAIL` through Resend:
 *
 * - the `action` digest, every hour: the `action` notifications no email has
 *   counted and nobody has read, and one reminder for each notification of a
 *   `tracked` kind still unresolved 12 hours after it was written;
 * - the `info` digest, once a day: the `info` notifications no email has
 *   counted.
 *
 * Neither is sent when it would be empty. Why the inbox is emailed at all,
 * and why in two streams, is on `adminNotifications` and on
 * `AdminNotificationUrgency`.
 *
 * @design No code per kind
 *
 * The emails group rows by `kind` and take each group's wording and link
 * from `ADMIN_NOTIFICATION_KINDS`. A new kind is emailed without a change
 * here.
 *
 * @design An email carries counts and links, nothing else
 *
 * Everything interpolated is a count, a string from
 * `ADMIN_NOTIFICATION_KINDS`, or the site URL. Not a target id (the links
 * are to list pages), and nothing a member wrote: the rows do not hold it
 * (see `adminNotifications`), and a mailbox is a place the moderation
 * tooling can neither erase nor anonymise.
 *
 * @design A read `action` notification is not emailed; an `info` one is
 *
 * The hourly email exists to reach a moderator who is not looking. A row
 * somebody already read in the panel (or that was resolved, which marks it
 * read) needs no email. The daily email is different: it is how the operator
 * is told of blocks at all, which App Store review expects ("blocking should
 * also notify the developer"), so it counts every `info` row once whether or
 * not the inbox was open in between.
 *
 * @design Resend is constructed per call
 *
 * The client is created after the configuration check, so this module can be
 * imported (by tests, and by builds without `RESEND_API_KEY`) without
 * touching the API key.
 */
import { SITE_URL } from '@/config';
import { escapeHtml } from '@blindfold-chess/features/utils';
import * as Sentry from '@sentry/nextjs';
import { and, asc, eq, gt, inArray, isNull, lt, notInArray, sql } from 'drizzle-orm';
import { Resend } from 'resend';
import 'server-only';

import {
  type AdminNotificationDelivery,
  adminNotificationDeliveries,
  adminNotifications,
  db,
} from '@/lib/db';
import type { DbTx } from '@/lib/db/types';

import { type AdminNotificationUrgency, adminNotificationKind } from './kinds';

const HOUR_MS = 60 * 60 * 1000;

/**
 * A notification of a `tracked` kind still unresolved this long after it was
 * written earns one reminder. Half of the 24-hour review promise, so a
 * report the moderators passed over in the first email is put in front of
 * them again with time left to act.
 */
export const ADMIN_NOTIFICATION_REMINDER_AFTER_MS = 12 * HOUR_MS;

/**
 * The UTC hour from which a day's `info` digest may be written: 00:00 UTC,
 * 09:00 in Japan, where the operator is.
 */
export const INFO_DIGEST_HOUR_UTC = 0;

/**
 * How many hourly runs, starting at {@link INFO_DIGEST_HOUR_UTC}, may write
 * the day's `info` digest. More than one so that a run that failed outright
 * (a database outage at that minute) does not cost the whole day; few, so
 * the email comes at a predictable time of day rather than an hour after
 * whichever block happened to be the day's first.
 */
export const INFO_DIGEST_WINDOW_HOURS = 3;

/**
 * No new `info` digest is written within this long of the previous one. It
 * is what makes the digest daily: within one day's window a second run finds
 * the first run's delivery and writes nothing. Half a day, so it can never
 * reach the next day's window.
 */
export const INFO_DIGEST_MIN_INTERVAL_MS = 12 * HOUR_MS;

/**
 * A pending delivery this old is no longer sent automatically. Resend keeps
 * an idempotency key for 24 hours (https://resend.com/changelog/idempotency-keys);
 * past that, sending the stored payload again could deliver a second copy,
 * so the run stops an hour short and asks for a person.
 */
export const DELIVERY_NEEDS_REVIEW_AFTER_MS = 23 * HOUR_MS;

export type AdminDigestResult = {
  /** True only when Resend accepted an email and the delivery was completed. */
  sent: boolean;
  /** Notifications the email counted for the first time. */
  newCount: number;
  /** Notifications the email reminded about. */
  reminderCount: number;
};

export type AdminDigestsResult = {
  /** False when a recipient, the sender or the API key is missing; nothing was attempted. */
  configured: boolean;
  action: AdminDigestResult;
  info: AdminDigestResult;
};

const NOTHING_SENT: AdminDigestResult = { sent: false, newCount: 0, reminderCount: 0 };

/**
 * Sends whichever of the two digests is due and not empty.
 *
 * A missing address or API key raises the Sentry warning
 * `admin-notifications-notify-unconfigured` (variable names only) and stamps
 * nothing, so the rows are emailed once the settings exist. A failed send
 * throws after the other digest has had its turn; the delivery stays pending
 * and the next run sends the same payload under the same idempotency key.
 */
export async function deliverAdminDigests(now: Date = new Date()): Promise<AdminDigestsResult> {
  const to = process.env.MODERATION_NOTIFY_EMAIL || process.env.CONTACT_TO_EMAIL;
  const from = process.env.CONTACT_FROM_EMAIL;
  const apiKey = process.env.RESEND_API_KEY;
  if (!to || !from || !apiKey) {
    // Variable names only; the values are addresses and a secret.
    const missing = [
      !to && 'MODERATION_NOTIFY_EMAIL / CONTACT_TO_EMAIL',
      !from && 'CONTACT_FROM_EMAIL',
      !apiKey && 'RESEND_API_KEY',
    ].filter(Boolean);
    console.warn(`[admin-notifications] digests not sent; missing ${missing.join(', ')}`);
    Sentry.captureMessage('admin-notifications-notify-unconfigured', {
      level: 'warning',
      extra: { missing },
    });
    return { configured: false, action: NOTHING_SENT, info: NOTHING_SENT };
  }

  // One digest failing must not keep the other from going out in this run.
  const [action, info] = await Promise.allSettled([
    deliverDigest('action', { from, to, apiKey }, now),
    deliverDigest('info', { from, to, apiKey }, now),
  ]);
  if (action.status === 'rejected') throw action.reason;
  if (info.status === 'rejected') throw info.reason;
  return { configured: true, action: action.value, info: info.value };
}

type MailSettings = { from: string; to: string; apiKey: string };
type KindRow = { id: string; kind: string; createdAt: Date };

async function deliverDigest(
  digest: AdminNotificationUrgency,
  mail: MailSettings,
  now: Date
): Promise<AdminDigestResult> {
  const delivery = await db.transaction(async (tx) => {
    // Two runs at once (a manual call beside the scheduled one) must not
    // each write a delivery for the same rows.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${'admin_notification_digest:' + digest}, 0))`
    );
    const [pending] = await tx
      .select()
      .from(adminNotificationDeliveries)
      .where(
        and(
          eq(adminNotificationDeliveries.digest, digest),
          isNull(adminNotificationDeliveries.sentAt)
        )
      )
      .limit(1);
    if (pending) return pending;
    return digest === 'action'
      ? writeActionDelivery(tx, mail, now)
      : writeInfoDelivery(tx, mail, now);
  });
  if (!delivery) return NOTHING_SENT;

  if (now.getTime() - delivery.createdAt.getTime() >= DELIVERY_NEEDS_REVIEW_AFTER_MS) {
    Sentry.captureMessage('admin-notifications-delivery-needs-review', {
      level: 'error',
      extra: { digest, deliveryId: delivery.id },
    });
    throw new Error(`Admin notification delivery ${delivery.id} requires operator reconciliation`);
  }

  const { error } = await new Resend(mail.apiKey).emails.send(delivery.payload, {
    idempotencyKey: `admin-notifications/${delivery.id}`,
  });
  if (error) throw new Error(`Admin notification ${digest} digest send failed: ${error.message}`);

  await db.transaction(async (tx) => {
    if (delivery.notificationIds.length > 0) {
      await tx
        .update(adminNotifications)
        .set({ emailedAt: now })
        .where(
          and(
            inArray(adminNotifications.id, delivery.notificationIds),
            isNull(adminNotifications.emailedAt)
          )
        );
    }
    if (delivery.reminderIds.length > 0) {
      await tx
        .update(adminNotifications)
        .set({ remindedAt: now })
        .where(
          and(
            inArray(adminNotifications.id, delivery.reminderIds),
            isNull(adminNotifications.remindedAt)
          )
        );
    }
    await tx
      .update(adminNotificationDeliveries)
      .set({ sentAt: now })
      .where(eq(adminNotificationDeliveries.id, delivery.id));
  });

  const newIds = new Set(delivery.notificationIds);
  return {
    sent: true,
    newCount: delivery.notificationIds.length,
    reminderCount: delivery.reminderIds.filter((id) => !newIds.has(id)).length,
  };
}

/** Writes the hourly delivery, or nothing when there is nothing to say. */
async function writeActionDelivery(
  tx: DbTx,
  mail: MailSettings,
  now: Date
): Promise<AdminNotificationDelivery | null> {
  const fresh: KindRow[] = await tx
    .select({
      id: adminNotifications.id,
      kind: adminNotifications.kind,
      createdAt: adminNotifications.createdAt,
    })
    .from(adminNotifications)
    .where(
      and(
        eq(adminNotifications.urgency, 'action'),
        isNull(adminNotifications.emailedAt),
        isNull(adminNotifications.readAt)
      )
    )
    .orderBy(asc(adminNotifications.createdAt));

  const reminderCutoff = new Date(now.getTime() - ADMIN_NOTIFICATION_REMINDER_AFTER_MS);
  const freshIds = fresh.map((row) => row.id);
  const reminders: KindRow[] = await tx
    .select({
      id: adminNotifications.id,
      kind: adminNotifications.kind,
      createdAt: adminNotifications.createdAt,
    })
    .from(adminNotifications)
    .where(
      and(
        eq(adminNotifications.urgency, 'action'),
        isNull(adminNotifications.resolvedAt),
        isNull(adminNotifications.remindedAt),
        lt(adminNotifications.createdAt, reminderCutoff),
        freshIds.length > 0 ? notInArray(adminNotifications.id, freshIds) : undefined
      )
    )
    .orderBy(asc(adminNotifications.createdAt));

  if (fresh.length === 0 && reminders.length === 0) return null;

  // A row first emailed when it is already past the reminder threshold (the
  // mail settings were missing until now) is not reminded about an hour
  // later: this email is its reminder too.
  const freshAlreadyStale = fresh.filter((row) => row.createdAt < reminderCutoff);

  const [created] = await tx
    .insert(adminNotificationDeliveries)
    .values({
      digest: 'action',
      payload: { from: mail.from, to: mail.to, ...buildActionEmail(fresh, reminders, now) },
      notificationIds: freshIds,
      reminderIds: [...reminders, ...freshAlreadyStale].map((row) => row.id),
      createdAt: now,
    })
    .returning();
  return created;
}

/**
 * Writes the daily delivery when the day's window is open, no `info` digest
 * was written recently, and there is something to say.
 */
async function writeInfoDelivery(
  tx: DbTx,
  mail: MailSettings,
  now: Date
): Promise<AdminNotificationDelivery | null> {
  const hoursIntoWindow = (now.getUTCHours() - INFO_DIGEST_HOUR_UTC + 24) % 24;
  if (hoursIntoWindow >= INFO_DIGEST_WINDOW_HOURS) return null;

  const [recent] = await tx
    .select({ id: adminNotificationDeliveries.id })
    .from(adminNotificationDeliveries)
    .where(
      and(
        eq(adminNotificationDeliveries.digest, 'info'),
        gt(
          adminNotificationDeliveries.createdAt,
          new Date(now.getTime() - INFO_DIGEST_MIN_INTERVAL_MS)
        )
      )
    )
    .limit(1);
  if (recent) return null;

  const rows: KindRow[] = await tx
    .select({
      id: adminNotifications.id,
      kind: adminNotifications.kind,
      createdAt: adminNotifications.createdAt,
    })
    .from(adminNotifications)
    .where(and(eq(adminNotifications.urgency, 'info'), isNull(adminNotifications.emailedAt)))
    .orderBy(asc(adminNotifications.createdAt));
  if (rows.length === 0) return null;

  const [created] = await tx
    .insert(adminNotificationDeliveries)
    .values({
      digest: 'info',
      payload: { from: mail.from, to: mail.to, ...buildInfoEmail(rows) },
      notificationIds: rows.map((row) => row.id),
      reminderIds: [],
      createdAt: now,
    })
    .returning();
  return created;
}

function plural(n: number, [singular, pluralForm]: readonly [string, string]): string {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

function link(path: string, text: string): string {
  return `<a href="${escapeHtml(`${SITE_URL}${path}`)}">${escapeHtml(text)}</a>`;
}

/** Rows grouped by kind, in the order each kind first appears. */
function byKind(rows: readonly KindRow[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.kind, (counts.get(row.kind) ?? 0) + 1);
  return counts;
}

/** One `<li>` per kind: its count, in the kind's own words, linking to the kind's list page. */
function kindItems(counts: Map<string, number>): string {
  return [...counts.entries()]
    .map(([kind, n]) => {
      const definition = adminNotificationKind(kind);
      return `<li>${link(definition.listHref, plural(n, definition.emailNoun))}</li>`;
    })
    .join('');
}

/** The kinds' own sentences, once each, for the kinds present. */
function kindNotes(kinds: Iterable<string>): string[] {
  const notes = new Set<string>();
  for (const kind of kinds) {
    const note = adminNotificationKind(kind).emailNote;
    if (note) notes.add(note);
  }
  return [...notes].map((note) => `<p>${escapeHtml(note)}</p>`);
}

const INBOX_LINK = `<p>${link('/admin/notifications', 'Open the admin notifications')}</p>`;

/**
 * Subject and body of the hourly email. The subject names the most pressing
 * thing in it: what is new, else what has waited 12 hours.
 */
function buildActionEmail(
  fresh: readonly KindRow[],
  reminders: readonly KindRow[],
  now: Date
): { subject: string; html: string } {
  const headline =
    fresh.length > 0
      ? plural(fresh.length, ['new item needs attention', 'new items need attention'])
      : plural(reminders.length, ['item waiting over 12 hours', 'items waiting over 12 hours']);

  const parts: string[] = [];
  if (fresh.length > 0) {
    parts.push('<p>New since the last email:</p>', `<ul>${kindItems(byKind(fresh))}</ul>`);
  }
  if (reminders.length > 0) {
    const oldest = Math.min(...reminders.map((row) => row.createdAt.getTime()));
    const oldestHours = Math.floor((now.getTime() - oldest) / HOUR_MS);
    parts.push(
      `<p>Still unresolved after 12 hours (the oldest for ${plural(oldestHours, ['hour', 'hours'])}):</p>`,
      `<ul>${kindItems(byKind(reminders))}</ul>`
    );
  }
  parts.push(...kindNotes([...fresh, ...reminders].map((row) => row.kind)), INBOX_LINK);
  return { subject: `[Blindfold Chess] ${headline}`, html: parts.join('\n') };
}

/** Subject and body of the daily email. */
function buildInfoEmail(rows: readonly KindRow[]): { subject: string; html: string } {
  const counts = byKind(rows);
  const [firstKind, firstCount] = [...counts.entries()][0];
  // With one kind (in practice: blocks) the subject says what it is.
  const headline =
    counts.size === 1
      ? plural(firstCount, adminNotificationKind(firstKind).emailNoun)
      : plural(rows.length, ['notification', 'notifications']);
  const parts = [
    '<p>Since the last daily summary:</p>',
    `<ul>${kindItems(counts)}</ul>`,
    ...kindNotes(counts.keys()),
    INBOX_LINK,
  ];
  return { subject: `[Blindfold Chess] Daily summary: ${headline}`, html: parts.join('\n') };
}
