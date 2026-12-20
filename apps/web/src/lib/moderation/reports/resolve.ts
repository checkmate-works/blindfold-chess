import { and, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import 'server-only';

import { resolveAdminNotification } from '@/lib/admin-notifications/notify';
import { contentReports, db, positions } from '@/lib/db';
import type { DbTx } from '@/lib/db/types';
import { logModerationAction } from '@/lib/moderation/audit';

import { reportNotificationKey } from './notification-key';
import type { ReportTargetType } from './types';

/**
 * Closing content reports (通報の解決).
 *
 * @design Resolved per target
 *
 * A moderator decides what to do with a piece of content, not with each
 * report about it. Every function here therefore takes a target
 * (`targetType` + `targetId`), and closing it closes only the reviewed report IDs that
 * are still open. New reports remain available for the next review. The queue (`./queue.ts`)
 * shows one row per target for the same reason.
 *
 * @design State table plus audit row
 *
 * The report rows carry the state (`open` → `actioned` / `dismissed`); the
 * decision itself is appended to `moderation_actions` as `resolve_report` or
 * `dismiss_report`, with the closed report ids in `metadata.reportIds`. Both
 * are written in one transaction, so a closed report always has the audit
 * row that closed it.
 */

/** How the open reports on a target are being closed. */
export type ReportClosure = {
  reportIds: string[];
  targetType: ReportTargetType;
  targetId: string;
  status: 'actioned' | 'dismissed';
  resolvedBy: string;
  resolvedAt: Date;
};

/**
 * Mark the reviewed open reports on the target as `status`, inside the caller's
 * transaction, and return the ids it closed. Reports already resolved are
 * left as they are, so an empty array means another moderator got there
 * first (or nothing was open).
 *
 * When that leaves the target with no open report, its notification in the
 * admin inbox is resolved in the same transaction, which also marks it read:
 * a moderator who resolves a target from the queue does not have to go back
 * and dismiss the notification about it. A report that arrived on the target
 * after the moderator's review stays open, and so does the notification.
 */
export async function closeOpenReports(tx: DbTx, closure: ReportClosure): Promise<string[]> {
  if (closure.reportIds.length === 0) return [];
  const rows = await tx
    .update(contentReports)
    .set({
      status: closure.status,
      resolvedAt: closure.resolvedAt,
      resolvedBy: closure.resolvedBy,
    })
    .where(
      and(
        eq(contentReports.targetType, closure.targetType),
        eq(contentReports.targetId, closure.targetId),
        eq(contentReports.status, 'open'),
        inArray(contentReports.id, closure.reportIds)
      )
    )
    .returning({ id: contentReports.id });

  if (rows.length > 0) {
    await resolveAdminNotification(
      tx,
      reportNotificationKey(closure.targetType, closure.targetId),
      async () => {
        const [stillOpen] = await tx
          .select({ id: contentReports.id })
          .from(contentReports)
          .where(
            and(
              eq(contentReports.targetType, closure.targetType),
              eq(contentReports.targetId, closure.targetId),
              eq(contentReports.status, 'open')
            )
          )
          .limit(1);
        return stillOpen === undefined;
      }
    );
  }
  return rows.map((row) => row.id);
}

/** What the moderator chose; recorded in the audit row's metadata. */
export type ReportResolution = 'remove' | 'reset_profile' | 'ban' | 'handled' | 'dismiss';

/**
 * Close the target's open reports and append the audit row in one
 * transaction. `dismiss` writes `dismiss_report` and leaves the reports
 * `dismissed`; every other resolution writes `resolve_report` and leaves
 * them `actioned`.
 *
 * Returns the closed ids. When nothing was open any more (a concurrent
 * resolution), no audit row is written: there is no decision to record.
 */
export async function recordReportResolution(input: {
  reportIds: string[];
  targetType: ReportTargetType;
  targetId: string;
  resolution: ReportResolution;
  actorId: string;
  reason: string;
  /** Resolve with `getClientIp()` before calling: see `logModerationAction`. */
  ipAddress: string | null;
}): Promise<string[]> {
  const dismissed = input.resolution === 'dismiss';
  return db.transaction(async (tx) => {
    const reportIds = await closeOpenReports(tx, {
      reportIds: input.reportIds,
      targetType: input.targetType,
      targetId: input.targetId,
      status: dismissed ? 'dismissed' : 'actioned',
      resolvedBy: input.actorId,
      resolvedAt: new Date(),
    });
    if (reportIds.length === 0) return reportIds;

    await logModerationAction(tx, {
      actorId: input.actorId,
      action: dismissed ? 'dismiss_report' : 'resolve_report',
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      metadata: { reportIds, reportCount: reportIds.length, resolution: input.resolution },
      ipAddress: input.ipAddress,
    });
    return reportIds;
  });
}

/**
 * Whether the target has open reports, and who its author was when last
 * reported. The author comes from the reports rather than from the content
 * because the content may already be deleted, and a ban must still reach
 * whoever wrote it.
 */
export async function getOpenReportSummary(
  targetType: ReportTargetType,
  targetId: string
): Promise<{ hasOpenReports: boolean; authorId: string | null; reportIds: string[] }> {
  const where = and(
    eq(contentReports.targetType, targetType),
    eq(contentReports.targetId, targetId),
    eq(contentReports.status, 'open')
  );
  const open = await db.select({ id: contentReports.id }).from(contentReports).where(where);
  if (open.length === 0) return { hasOpenReports: false, authorId: null, reportIds: [] };

  const [authored] = await db
    .select({ authorId: contentReports.targetAuthorId })
    .from(contentReports)
    .where(and(where, isNotNull(contentReports.targetAuthorId)))
    .orderBy(desc(contentReports.createdAt))
    .limit(1);
  return {
    hasOpenReports: true,
    authorId: authored?.authorId ?? null,
    reportIds: open.map((row) => row.id),
  };
}

/**
 * The stored `positions.type` of a position that is not deleted, or null.
 * The admin removal differs by type (`memory` and `puzzle` have separate
 * delete actions, as their list pages filter on this column), so the queue
 * has to know which one it is removing.
 */
export async function getLivePositionType(positionId: string): Promise<string | null> {
  const [row] = await db
    .select({ type: positions.type })
    .from(positions)
    .where(and(eq(positions.id, positionId), isNull(positions.deletedAt)))
    .limit(1);
  return row?.type ?? null;
}
