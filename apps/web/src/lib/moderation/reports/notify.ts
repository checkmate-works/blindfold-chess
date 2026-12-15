import { SITE_URL } from '@/config';
import { escapeHtml } from '@blindfold-chess/features/utils';
import * as Sentry from '@sentry/nextjs';
import { and, count, eq, isNull, lt, min } from 'drizzle-orm';
import 'server-only';

import { contentReports, db } from '@/lib/db';

import { deliverReportDigest } from './notification-delivery';
import type { ReportTargetType } from './types';

const HOUR_MS = 60 * 60 * 1000;

/**
 * An open report this old, not yet reminded about, earns one reminder email.
 * Half of the 24-hour review promise, so a report the moderators skipped in
 * the first email is put in front of them again with time left to act.
 */
export const REPORT_REMINDER_AFTER_MS = 12 * HOUR_MS;

/**
 * An open report this old has broken the promise in the terms to review every
 * report within 24 hours. That is raised in Sentry on every run while it
 * holds, independently of the email, because a moderator who stopped reading
 * the mailbox is exactly the case the email cannot catch.
 */
export const REPORT_OVERDUE_AFTER_MS = 24 * HOUR_MS;

export type ContentReportNotificationResult = {
  /** True only when an email was handed to Resend without error. */
  sent: boolean;
  /** Open reports no email has counted yet. */
  newCount: number;
  /** Open reports older than the reminder threshold that have not been reminded about. */
  staleCount: number;
  /** Open reports older than the review promise (24 hours). */
  overdueCount: number;
  /**
   * Blocks between members counted by the digest this run sent. 0 when the
   * run sent nothing, including when it was not configured to send: blocks
   * are only counted at the moment a digest is written.
   */
  newBlockCount: number;
};

type NewReportRow = { id: string; targetType: ReportTargetType; targetId: string };
type StaleReportRow = { id: string; createdAt: Date };

/**
 * Email the moderators one digest of content reports that need attention and
 * of new blocks between members.
 *
 * @description
 * Run hourly by `/api/cron/notify-content-reports`. Reads the open reports no
 * email has counted yet (`notified_at IS NULL`), the open reports older
 * than 12 hours that have not been reminded about (`reminded_at IS NULL`),
 * and the number of blocks made since the previous digest counted them, and
 * when there is at least one of any of the three, sends a single email to
 * `MODERATION_NOTIFY_EMAIL` (falling back to `CONTACT_TO_EMAIL`) from
 * `CONTACT_FROM_EMAIL`. Only after Resend accepts it are the new reports
 * stamped `notified_at` and the stale ones `reminded_at`; a failed send
 * throws, nothing is stamped, and the next hour's run resends the same email.
 * Separately, any open report older than 24 hours raises the Sentry warning
 * `content-reports-overdue`; a missing address or API key raises
 * `content-reports-notify-unconfigured` and stamps nothing.
 *
 * @design One hourly digest, not an email per report
 *
 * Mailing on every report would turn a burst of reports into a flood of
 * email, which is both noise for a single moderator and a way for someone to
 * bury a real report. The hourly schedule normally produces at most 24 digests per day.
 * A durable batch preserves its payload and idempotency key across retries.
 * Batches older than 23 hours need operator reconciliation before delivery
 * resumes. Each report is included in two notification phases at most: when it is new, and once more if it is still open after
 * 12 hours.
 *
 * @design A block is reported to the operator, not only acted on
 *
 * Blocking is something a member does for themselves: it takes effect at
 * once and asks nothing of a moderator. But a member blocking another is
 * also a signal that something went wrong between them, and the operator of
 * a service with user-generated content is expected to hear it (Apple's App
 * Store review states it as "blocking should also notify the developer").
 * Without this, a block left only a row in the admin Activity Log that
 * nobody was prompted to read. So new blocks alone are enough to send a
 * digest, and the digest gives their number and a link to the Activity Log
 * filtered to blocks, where the same admin gate that protects the reports
 * shows who blocked whom. How blocks are counted exactly once without a
 * marker on the block row is described on `deliverReportDigest`.
 *
 * @design The email carries counts and links, nothing else
 *
 * The body says how many reports arrived, on how many targets, of which
 * target types, how many are waiting and how old the oldest is, and links to
 * `/admin/reports`; and how many blocks are new, with a link to
 * `/admin/activity-log?action=block`. It never carries the reported content,
 * the reporter's details, usernames or ids, for a block as for a report:
 * reported content may be objectionable or personal data, who blocked whom
 * is personal data, and copying either into a mailbox would put it somewhere
 * the moderation tooling cannot delete or anonymise it. The moderator reads
 * both behind the admin gate.
 *
 * @design The overdue warning carries no identifiers
 *
 * `extra` holds only the count and the age in hours of the oldest overdue
 * report. Sentry is an external service; nothing in this alert needs to say
 * who reported what.
 *
 * @design Resend is constructed per call
 *
 * The client is created inside the function, after the configuration check,
 * so this module can be imported (by tests, and by builds without
 * `RESEND_API_KEY`) without touching the API key at import time.
 */
export async function notifyOpenContentReports(
  now: Date = new Date()
): Promise<ContentReportNotificationResult> {
  const reminderCutoff = new Date(now.getTime() - REPORT_REMINDER_AFTER_MS);
  const overdueCutoff = new Date(now.getTime() - REPORT_OVERDUE_AFTER_MS);
  const isOpen = eq(contentReports.status, 'open');

  const newReports: NewReportRow[] = await db
    .select({
      id: contentReports.id,
      targetType: contentReports.targetType,
      targetId: contentReports.targetId,
    })
    .from(contentReports)
    .where(and(isOpen, isNull(contentReports.notifiedAt)));

  const staleReports: StaleReportRow[] = await db
    .select({ id: contentReports.id, createdAt: contentReports.createdAt })
    .from(contentReports)
    .where(
      and(isOpen, lt(contentReports.createdAt, reminderCutoff), isNull(contentReports.remindedAt))
    );

  const [overdue] = await db
    .select({ count: count(), oldest: min(contentReports.createdAt) })
    .from(contentReports)
    .where(and(isOpen, lt(contentReports.createdAt, overdueCutoff)));

  const overdueCount = Number(overdue?.count ?? 0);
  if (overdueCount > 0) {
    const oldestHours = overdue?.oldest ? hoursSince(overdue.oldest, now) : null;
    console.warn(
      `[content-reports] ${overdueCount} open report(s) older than 24 hours (oldest ${oldestHours ?? '?'}h)`
    );
    Sentry.captureMessage('content-reports-overdue', {
      level: 'warning',
      extra: { count: overdueCount, oldestHours },
    });
  }

  const result: ContentReportNotificationResult = {
    sent: false,
    newCount: newReports.length,
    staleCount: staleReports.length,
    overdueCount,
    newBlockCount: 0,
  };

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
    console.warn(`[content-reports] digest not sent; missing ${missing.join(', ')}`);
    Sentry.captureMessage('content-reports-notify-unconfigured', {
      level: 'warning',
      extra: { missing },
    });
    return result;
  }

  const delivery = await deliverReportDigest(
    {
      from,
      to,
      newReportIds: newReports.map((row) => row.id),
      reminderReportIds: staleReports.map((row) => row.id),
      buildEmail: (newBlockCount) => buildDigestEmail(newReports, staleReports, newBlockCount, now),
    },
    apiKey,
    now
  );
  return { ...result, ...delivery };
}

function hoursSince(value: Date | string, now: Date): number {
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Math.floor((now.getTime() - time) / HOUR_MS);
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/**
 * Subject and HTML body of the digest. Everything interpolated is a count, a
 * target type from the closed `REPORT_TARGET_TYPES` vocabulary, or the site
 * URL — never anything a member wrote.
 *
 * The subject names the most pressing thing in the email: new reports, else
 * reports that have waited 12 hours, else new blocks. Reports come first
 * because they carry a deadline and need a decision; a block is already in
 * effect and is there to be read.
 */
function buildDigestEmail(
  newReports: readonly NewReportRow[],
  staleReports: readonly StaleReportRow[],
  newBlockCount: number,
  now: Date
): { subject: string; html: string } {
  const headline =
    newReports.length > 0
      ? plural(newReports.length, 'new content report')
      : staleReports.length > 0
        ? `${plural(staleReports.length, 'report')} waiting over 12 hours`
        : plural(newBlockCount, 'new block');
  const subject = `[Blindfold Chess] ${headline}`;

  const parts: string[] = [];

  if (newReports.length > 0) {
    const targetCount = new Set(newReports.map((row) => `${row.targetType}:${row.targetId}`)).size;
    const byType = new Map<string, number>();
    for (const row of newReports) {
      byType.set(row.targetType, (byType.get(row.targetType) ?? 0) + 1);
    }
    const typeItems = [...byType.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([type, n]) => `<li>${escapeHtml(type)}: ${n}</li>`)
      .join('');
    parts.push(
      `<p>${plural(newReports.length, 'new report')} on ${plural(targetCount, 'target')}.</p>`,
      `<ul>${typeItems}</ul>`
    );
  }

  if (staleReports.length > 0) {
    const oldest = Math.min(...staleReports.map((row) => new Date(row.createdAt).getTime()));
    const oldestHours = hoursSince(new Date(oldest), now);
    parts.push(
      `<p>${plural(staleReports.length, 'report')} still open after 12 hours; the oldest is ${plural(oldestHours, 'hour')} old.</p>`
    );
  }

  // The deadline and the queue belong to reports; a digest that only counts
  // blocks would otherwise send the moderator to an empty queue.
  if (newReports.length > 0 || staleReports.length > 0) {
    const queueUrl = escapeHtml(`${SITE_URL}/admin/reports`);
    parts.push(
      `<p>Every report must be reviewed within 24 hours of its arrival.</p>`,
      `<p><a href="${queueUrl}">Open the report queue</a></p>`
    );
  }

  if (newBlockCount > 0) {
    const blocksUrl = escapeHtml(`${SITE_URL}/admin/activity-log?action=block`);
    parts.push(
      `<p>${plural(newBlockCount, 'new block')} between members since the last digest. A block is already in effect and needs no decision.</p>`,
      `<p><a href="${blocksUrl}">Open the blocks in the activity log</a></p>`
    );
  }

  return { subject, html: parts.join('\n') };
}
