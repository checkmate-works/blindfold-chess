import { type SQL, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

/**
 * SQL: the UTC calendar day (`YYYY-MM-DD`) a `timestamptz` column falls on,
 * to group rows per day by. The zone is spelled out because `DATE()` alone
 * would follow the connection's.
 */
export function utcDateSql(column: AnyPgColumn): SQL<string> {
  return sql<string>`DATE(${column} AT TIME ZONE 'UTC')`;
}
