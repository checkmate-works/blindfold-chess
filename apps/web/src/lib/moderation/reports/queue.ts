import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import 'server-only';

import { contentReports, db, profiles } from '@/lib/db';

import type { ReportReason, ReportSnapshot, ReportStatus, ReportTargetType } from './types';

/**
 * Reading the moderators' report queue (通報キュー).
 *
 * @design One row per target
 *
 * A moderator decides what to do with a piece of content, not with each
 * report about it, and resolving a target closes all of its open reports at
 * once (`./resolve.ts`). The queue therefore groups reports by target: how
 * many, for which reasons, since when, and the most recent snapshot. The
 * open queue is oldest-first by the target's first report, which is the
 * clock the moderators answer to.
 *
 * @design The reporter's track record
 *
 * Reports never hide anything by themselves, so the defence against members
 * filing false reports is a person noticing them. The detail view shows, for
 * each reporter, how many reports they have filed and how many of those were
 * actioned or dismissed; a reporter whose reports are mostly dismissed is
 * someone to look at, and the existing ban deals with them. The reported
 * author's history (how many of their targets were actioned before) is shown
 * next to it.
 */

/** One reported target in the queue. */
export type ReportedTargetRow = {
  targetType: ReportTargetType;
  targetId: string;
  /** The author recorded on the most recent report; null once the account is gone. */
  targetAuthorId: string | null;
  targetAuthorUsername: string | null;
  reportCount: number;
  /** Reports per reason, only the reasons that occur. */
  reasonCounts: Partial<Record<ReportReason, number>>;
  firstReportedAt: Date;
  lastReportedAt: Date;
  /** For the resolved list: when the latest of its reports was resolved. */
  lastResolvedAt: Date | null;
  latestSnapshot: ReportSnapshot;
};

/**
 * One page of reported targets. `open` lists targets with open reports,
 * oldest first report first; `resolved` lists targets by their resolved
 * reports, most recently resolved first. A target can appear in both when it
 * was reported again after a resolution.
 */
export async function listReportedTargets(params: {
  status: 'open' | 'resolved';
  page: number;
  pageSize: number;
}): Promise<{ rows: ReportedTargetRow[]; totalCount: number }> {
  const where =
    params.status === 'open'
      ? eq(contentReports.status, 'open')
      : ne(contentReports.status, 'open');

  const firstReportedAt = sql<Date>`min(${contentReports.createdAt})`.mapWith(
    contentReports.createdAt
  );
  const lastResolvedAt = sql<Date | null>`max(${contentReports.resolvedAt})`.mapWith(
    contentReports.resolvedAt
  );

  const page = Math.max(1, Math.floor(params.page));
  const [groups, [total]] = await Promise.all([
    db
      .select({
        targetType: contentReports.targetType,
        targetId: contentReports.targetId,
        reportCount: sql<number>`count(*)::int`,
        reasons: sql<ReportReason[]>`array_agg(${contentReports.reason})`,
        firstReportedAt,
        lastReportedAt: sql<Date>`max(${contentReports.createdAt})`.mapWith(
          contentReports.createdAt
        ),
        lastResolvedAt,
        targetAuthorId: sql<
          string | null
        >`(array_agg(${contentReports.targetAuthorId} order by ${contentReports.createdAt} desc))[1]`,
        latestSnapshot:
          sql<ReportSnapshot>`(array_agg(${contentReports.contentSnapshot} order by ${contentReports.createdAt} desc))[1]`.mapWith(
            contentReports.contentSnapshot
          ),
      })
      .from(contentReports)
      .where(where)
      .groupBy(contentReports.targetType, contentReports.targetId)
      .orderBy(
        ...(params.status === 'open'
          ? [asc(firstReportedAt), asc(contentReports.targetId)]
          : [desc(lastResolvedAt), asc(contentReports.targetId)])
      )
      .limit(params.pageSize)
      .offset((page - 1) * params.pageSize),
    db.select({ count: countDistinctTargets() }).from(contentReports).where(where),
  ]);

  const usernames = await usernamesOf(groups.map((g) => g.targetAuthorId));

  return {
    rows: groups.map((g) => ({
      targetType: g.targetType,
      targetId: g.targetId,
      targetAuthorId: g.targetAuthorId,
      targetAuthorUsername: g.targetAuthorId ? (usernames.get(g.targetAuthorId) ?? null) : null,
      reportCount: g.reportCount,
      reasonCounts: tallyReasons(g.reasons),
      firstReportedAt: g.firstReportedAt,
      lastReportedAt: g.lastReportedAt,
      lastResolvedAt: g.lastResolvedAt ?? null,
      latestSnapshot: g.latestSnapshot,
    })),
    totalCount: total?.count ?? 0,
  };
}

/** How many targets have at least one open report; the count the admin overview shows. */
export async function countOpenReportedTargets(): Promise<number> {
  const [row] = await db
    .select({ count: countDistinctTargets() })
    .from(contentReports)
    .where(eq(contentReports.status, 'open'));
  return row?.count ?? 0;
}

/** One report on the target, as the detail view lists it. */
export type ReportedTargetReport = {
  id: string;
  reporterId: string | null;
  reporterUsername: string | null;
  reason: ReportReason;
  details: string | null;
  snapshot: ReportSnapshot;
  contentHash: string;
  status: ReportStatus;
  createdAt: Date;
  resolvedAt: Date | null;
};

/** A reporter's record across every report they have filed. */
export type ReporterHistory = { total: number; actioned: number; dismissed: number };

export type ReportedTargetDetail = {
  /** Every report on the target, resolved ones included, oldest first. */
  reports: ReportedTargetReport[];
  /** Keyed by reporter id. */
  reporterHistory: ReadonlyMap<string, ReporterHistory>;
  author: {
    id: string;
    username: string | null;
    banned: boolean;
    /** Distinct targets by this author with an actioned report, this one included. */
    actionedTargetCount: number;
  } | null;
};

/**
 * Everything the detail view shows about one target's reports. `null` when
 * nobody ever reported it.
 *
 * Reporter ids are only for the admin screen: they must never reach the
 * reported member or anyone else.
 */
export async function getReportedTargetDetail(
  targetType: ReportTargetType,
  targetId: string
): Promise<ReportedTargetDetail | null> {
  const reports = await db
    .select({
      id: contentReports.id,
      reporterId: contentReports.reporterId,
      targetAuthorId: contentReports.targetAuthorId,
      reason: contentReports.reason,
      details: contentReports.details,
      snapshot: contentReports.contentSnapshot,
      contentHash: contentReports.contentHash,
      status: contentReports.status,
      createdAt: contentReports.createdAt,
      resolvedAt: contentReports.resolvedAt,
    })
    .from(contentReports)
    .where(and(eq(contentReports.targetType, targetType), eq(contentReports.targetId, targetId)))
    .orderBy(asc(contentReports.createdAt), asc(contentReports.id));
  if (reports.length === 0) return null;

  const reporterIds = unique(reports.map((r) => r.reporterId));
  // The author recorded on the most recent report that still has one.
  const authorId =
    [...reports].reverse().find((r) => r.targetAuthorId !== null)?.targetAuthorId ?? null;

  const [history, authorRows, authorActioned, usernames] = await Promise.all([
    reporterIds.length === 0
      ? Promise.resolve([])
      : db
          .select({
            reporterId: contentReports.reporterId,
            total: sql<number>`count(*)::int`,
            actioned: sql<number>`(count(*) filter (where ${contentReports.status} = 'actioned'))::int`,
            dismissed: sql<number>`(count(*) filter (where ${contentReports.status} = 'dismissed'))::int`,
          })
          .from(contentReports)
          .where(inArray(contentReports.reporterId, reporterIds))
          .groupBy(contentReports.reporterId),
    authorId === null
      ? Promise.resolve([])
      : db
          .select({ username: profiles.username, bannedAt: profiles.bannedAt })
          .from(profiles)
          .where(eq(profiles.id, authorId))
          .limit(1),
    authorId === null
      ? Promise.resolve([])
      : db
          .select({ count: countDistinctTargets() })
          .from(contentReports)
          .where(
            and(eq(contentReports.targetAuthorId, authorId), eq(contentReports.status, 'actioned'))
          ),
    usernamesOf(reporterIds),
  ]);

  const reporterHistory = new Map<string, ReporterHistory>();
  for (const row of history) {
    if (row.reporterId === null) continue;
    reporterHistory.set(row.reporterId, {
      total: row.total,
      actioned: row.actioned,
      dismissed: row.dismissed,
    });
  }

  const authorRow = authorRows[0];
  return {
    reports: reports.map((r) => ({
      id: r.id,
      reporterId: r.reporterId,
      reporterUsername: r.reporterId ? (usernames.get(r.reporterId) ?? null) : null,
      reason: r.reason,
      details: r.details,
      snapshot: r.snapshot,
      contentHash: r.contentHash,
      status: r.status,
      createdAt: r.createdAt,
      resolvedAt: r.resolvedAt,
    })),
    reporterHistory,
    author:
      authorId === null
        ? null
        : {
            id: authorId,
            username: authorRow?.username ?? null,
            banned: authorRow?.bannedAt != null,
            actionedTargetCount: authorActioned[0]?.count ?? 0,
          },
  };
}

/** `count(distinct (target_type, target_id))`: reports grouped into targets. */
function countDistinctTargets() {
  return sql<number>`count(distinct (${contentReports.targetType}, ${contentReports.targetId}))::int`;
}

function tallyReasons(reasons: readonly ReportReason[]): Partial<Record<ReportReason, number>> {
  const counts: Partial<Record<ReportReason, number>> = {};
  for (const reason of reasons) {
    counts[reason] = (counts[reason] ?? 0) + 1;
  }
  return counts;
}

function unique(ids: readonly (string | null)[]): string[] {
  return [...new Set(ids.filter((id): id is string => id !== null))];
}

/**
 * Current usernames by user id. Soft-deleted accounts keep their profile row
 * and so their name, which is what the admin user link expects.
 */
async function usernamesOf(ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const wanted = unique(ids);
  if (wanted.length === 0) return new Map();
  const rows = await db
    .select({ id: profiles.id, username: profiles.username })
    .from(profiles)
    .where(inArray(profiles.id, wanted));
  return new Map(rows.map((row) => [row.id, row.username]));
}
