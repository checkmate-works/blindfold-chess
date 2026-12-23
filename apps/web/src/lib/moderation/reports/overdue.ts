import * as Sentry from '@sentry/nextjs';
import { and, count, eq, lt, min } from 'drizzle-orm';
import 'server-only';

import { contentReports, db } from '@/lib/db';

import { REPORT_REVIEW_DEADLINE_HOURS } from './types';

const HOUR_MS = 60 * 60 * 1000;

/**
 * An open report this old has broken the promise in the terms to review every
 * report within 24 hours.
 */
export const REPORT_OVERDUE_AFTER_MS = REPORT_REVIEW_DEADLINE_HOURS * HOUR_MS;

/**
 * Raises the Sentry warning `content-reports-overdue` while any report has
 * been open longer than {@link REPORT_OVERDUE_AFTER_MS}, and returns how
 * many there are. Run hourly, before the admin emails.
 *
 * @design Independent of the inbox and of email
 *
 * It reads `content_reports`, not `admin_notifications`, and it is raised on
 * every run while it holds, whatever was emailed, read or reminded about. A
 * moderator who stopped reading the mailbox, or who marked everything read
 * without deciding, is exactly the case the notifications cannot catch, and
 * the promise is about the report, not about a notification of it.
 *
 * @design The warning carries no identifiers
 *
 * `extra` holds only the count and the age in hours of the oldest overdue
 * report. Sentry is an external service; nothing in this alert needs to say
 * who reported what.
 */
export async function warnOverdueContentReports(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - REPORT_OVERDUE_AFTER_MS);
  const [overdue] = await db
    .select({ count: count(), oldest: min(contentReports.createdAt) })
    .from(contentReports)
    .where(and(eq(contentReports.status, 'open'), lt(contentReports.createdAt, cutoff)));

  const overdueCount = Number(overdue?.count ?? 0);
  if (overdueCount === 0) return 0;

  const oldestHours = overdue?.oldest
    ? Math.floor((now.getTime() - new Date(overdue.oldest).getTime()) / HOUR_MS)
    : null;
  console.warn(
    `[content-reports] ${overdueCount} open report(s) older than 24 hours (oldest ${oldestHours ?? '?'}h)`
  );
  Sentry.captureMessage('content-reports-overdue', {
    level: 'warning',
    extra: { count: overdueCount, oldestHours },
  });
  return overdueCount;
}
