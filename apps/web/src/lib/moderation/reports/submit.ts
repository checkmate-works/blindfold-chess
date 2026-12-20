import { and, count, eq, gt, or, sql } from 'drizzle-orm';
import 'server-only';

import type { ActionResult } from '@/lib/action-types';
import { notifyAdmins } from '@/lib/admin-notifications/notify';
import { contentReports, db } from '@/lib/db';
import { RATE_LIMITS, checkRateLimit } from '@/lib/security/rate-limit';
import { sanitizeUserText } from '@/lib/security/sanitize-user-text';
import { isValidUUID } from '@/lib/validations/uuid';

import { reportNotificationKey } from './notification-key';
import { loadReportTarget } from './targets';
import {
  REPORTS_PER_DAY,
  REPORT_DETAILS_MAX_LENGTH,
  isReportReason,
  isReportTargetType,
} from './types';

export type SubmitReportError =
  | 'invalidInput'
  | 'detailsRequired'
  | 'detailsTooLong'
  | 'targetNotFound'
  | 'cannotReportOwnContent'
  | 'rateLimited';

export type SubmitReportInput = {
  /** The signed-in, registered, not-banned member filing the report. Authenticated by the caller. */
  reporterId: string;
  targetType: unknown;
  targetId: unknown;
  reason: unknown;
  details: unknown;
};

/**
 * Files a content report (通報) for `reporterId`. Shared by the report page's
 * Server Action and the mobile API route; both authenticate (signed in,
 * registered, not banned) before calling it.
 *
 * Steps, in this order:
 *  0. Request-rate limit (`RATE_LIMITS.submitContentReportRequest`), counting
 *     every request including invalid and duplicate ones.
 *  1. Shape checks on type, id and reason (`invalidInput`).
 *  2. Details: sanitised; required for `other`; over
 *     `REPORT_DETAILS_MAX_LENGTH` is rejected, never silently cut.
 *  3. The target as the reporter can see it now (`targetNotFound` otherwise —
 *     missing, deleted and hidden-from-this-viewer are the same answer).
 *  4. Own content cannot be reported.
 *  5. One transaction under a per-reporter advisory lock: duplicate check,
 *     daily quota, insert, and the moderators' notification.
 *
 * @design One report per reporter, target and content
 *
 * A member reports the same target with the same content once. Content is
 * identified by the hash of the snapshot taken at report time, and the
 * database's unique key is (reporter, target, hash). A second report of the
 * same content, and any report of a target the member still has an open
 * report on, writes nothing and answers success with `alreadyReported: true`.
 * That keeps one member from inflating a target's count, and from re-raising
 * content the moderators already dismissed. The key cannot be the target id
 * alone: posts and profiles are edited in place under the same id, so "once
 * per id, forever" would leave a member unable to report a new violation the
 * author swapped in after a dismissal. Once the author changes the content
 * and the earlier report is resolved, it can be reported again (and that
 * counts towards the daily quota). Duplicates answer success so that the
 * screens need not tell "already reported" apart from "reported".
 *
 * @design Why the daily quota is not left to `checkRateLimit`
 *
 * Reports never hide anything by themselves — a moderator decides — so the
 * abuse that matters is volume: a member flooding the queue. New reports are
 * capped at `REPORTS_PER_DAY` per member per trailing 24 hours, and that
 * number is a promise on the moderators' workload. `checkRateLimit` counts
 * and records in separate statements, so concurrent requests can each see
 * room and all get through; good enough as a brake on abuse, not as a bound.
 * Here the count and the insert run in one transaction that first takes
 * `pg_advisory_xact_lock` keyed on the reporter, so a reporter's concurrent
 * submissions queue behind one another and cannot overshoot.
 *
 * The request-rate limit in step 0 is separate and cheaper: it covers the
 * paths the quota never counts (an invalid target, a target the member cannot
 * see, a duplicate), each of which still reads the target, so those reads
 * cannot be repeated at will.
 *
 * Nothing is written to `user_activity_log`: the reports themselves are the
 * record, in `content_reports`.
 *
 * @design The moderators are told in the same transaction
 *
 * A new report puts a `content_report` notification in the admin inbox
 * (`notifyAdmins`), in the transaction that inserts the report, so a stored
 * report always has its notification and the hourly email built from the
 * inbox cannot miss it. The notification is per target, not per report: its
 * dedupe key is the target ({@link reportNotificationKey}), so further
 * reports on a target that is still waiting add nothing, and the target gets
 * a new notification only when it is reported again after its reports were
 * resolved.
 */
export async function submitContentReport(
  input: SubmitReportInput
): Promise<ActionResult<{ alreadyReported: boolean }, SubmitReportError>> {
  const { reporterId } = input;

  const limit = await checkRateLimit(reporterId, RATE_LIMITS.submitContentReportRequest);
  if ('error' in limit) return { error: 'rateLimited' };

  const { targetType, targetId, reason } = input;
  if (
    !isReportTargetType(targetType) ||
    typeof targetId !== 'string' ||
    !isValidUUID(targetId) ||
    !isReportReason(reason)
  ) {
    return { error: 'invalidInput' };
  }
  if (input.details !== undefined && input.details !== null && typeof input.details !== 'string') {
    return { error: 'invalidInput' };
  }

  // One unit over the bound so that an over-long value survives sanitising
  // long enough to be rejected instead of being cut to fit.
  const details = sanitizeUserText(input.details as string | null | undefined, {
    maxLength: REPORT_DETAILS_MAX_LENGTH + 1,
  });
  if (reason === 'other' && details === null) return { error: 'detailsRequired' };
  if (details !== null && details.length > REPORT_DETAILS_MAX_LENGTH) {
    return { error: 'detailsTooLong' };
  }

  const target = await loadReportTarget(targetType, targetId, reporterId);
  if (!target) return { error: 'targetNotFound' };
  if (target.authorId === reporterId) return { error: 'cannotReportOwnContent' };

  return db.transaction(async (tx) => {
    // Serialises this reporter's submissions so the quota count below and
    // the insert cannot interleave with a concurrent request's.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${'content_report:' + reporterId}, 0))`
    );

    const [existing] = await tx
      .select({ id: contentReports.id })
      .from(contentReports)
      .where(
        and(
          eq(contentReports.reporterId, reporterId),
          eq(contentReports.targetType, targetType),
          eq(contentReports.targetId, targetId),
          or(eq(contentReports.contentHash, target.contentHash), eq(contentReports.status, 'open'))
        )
      )
      .limit(1);
    if (existing) return { success: true as const, alreadyReported: true };

    const [recent] = await tx
      .select({ value: count() })
      .from(contentReports)
      .where(
        and(
          eq(contentReports.reporterId, reporterId),
          gt(contentReports.createdAt, sql`now() - interval '24 hours'`)
        )
      );
    if ((recent?.value ?? 0) >= REPORTS_PER_DAY) return { error: 'rateLimited' as const };

    const inserted = await tx
      .insert(contentReports)
      .values({
        reporterId,
        targetType,
        targetId,
        targetAuthorId: target.authorId,
        reason,
        details,
        contentSnapshot: target.snapshot,
        contentHash: target.contentHash,
      })
      .onConflictDoNothing()
      .returning({ id: contentReports.id });

    // A conflict means the same report already exists; same answer as above.
    if (inserted.length === 0) return { success: true as const, alreadyReported: true };

    await notifyAdmins(tx, {
      kind: 'content_report',
      target: { type: targetType, id: targetId },
      dedupeKey: reportNotificationKey(targetType, targetId),
    });
    return { success: true as const, alreadyReported: false };
  });
}
