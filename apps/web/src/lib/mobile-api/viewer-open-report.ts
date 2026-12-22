import { type SQL, and, eq, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import 'server-only';

import { contentReports } from '@/lib/db/schema';

/**
 * SQL: the viewer has an open report on the row `targetId` holds. Resolved
 * reports do not count: once a moderator dismisses one, the content comes
 * back for the reporter as for everyone else.
 */
export function viewerOpenReportSql(
  viewerId: string,
  targetType: (typeof contentReports.$inferSelect)['targetType'],
  targetId: AnyPgColumn
): SQL<boolean> {
  return sql<boolean>`exists (select 1 from ${contentReports} where ${and(
    eq(contentReports.reporterId, viewerId),
    eq(contentReports.status, 'open'),
    eq(contentReports.targetType, targetType),
    eq(contentReports.targetId, targetId)
  )})`;
}
