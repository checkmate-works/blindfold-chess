import { cache } from 'react';

import { type SQL, and, desc, eq } from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';

import { AUTHOR_PROFILE_COLUMNS, db, presentableProfileJoinOn, profiles } from '@/lib/db';
import { countRows } from '@/lib/db/list-query';
import type { AuthorProfile } from '@/lib/users/author-profile';
import { UUID_RE } from '@/lib/validations/uuid';

type EditRequestTable = PgTable & {
  id: AnyPgColumn;
  proposerId: AnyPgColumn;
  status: AnyPgColumn;
  createdAt: AnyPgColumn;
};

/**
 * Builds the read-side query set shared by the chunk and position
 * edit-request domains. The two tables are structural twins (same state
 * machine, same proposer join, same one-pending-per-proposer invariant);
 * only the table and the parent FK column differ, so the queries are
 * generated rather than hand-copied.
 *
 * Unlike the mutation state machines (deliberately not unified — see
 * `./shared.ts`), these reads are genuinely identical.
 *
 * `columns` is what a request row is read as. The rows of `listForParent`
 * go to the detail page and from there to Client Components, so a table
 * with columns visitors must not get (the text check's verdict on a chunk
 * edit request) passes its public column list and the matching row type as
 * `TRow`; both reads that return rows then select exactly those. A table
 * with nothing to hide omits it and is read whole.
 *
 * `listed` narrows what `listForParent` and `countForParent` return, for a
 * table that keeps rows nobody is shown (a removed chunk edit request).
 */
export function makeEditRequestQueries<
  TTable extends EditRequestTable,
  TRow = TTable['$inferSelect'],
>({
  table,
  parentIdColumn,
  columns,
  listed,
}: {
  table: TTable;
  /** FK column on `table` pointing at the parent entity (chunk / position). */
  parentIdColumn: AnyPgColumn;
  /** The columns a request row is read as; the whole table when omitted. */
  columns?: Record<string, AnyPgColumn>;
  /** Which rows of any status are listed; all of them when omitted. */
  listed?: SQL;
}) {
  type RequestRow = TRow;
  const requestColumns = columns ?? (table as PgTable);

  /**
   * All edit requests for a parent, newest first, joined with each
   * proposer's profile (LEFT join so orphaned-author rows still surface
   * with `proposer = null`). Used on the detail page for both the owner's
   * review surface and the public read of past suggestions.
   */
  const listForParent = cache(
    async (
      parentId: string
    ): Promise<Array<{ request: RequestRow; proposer: AuthorProfile | null }>> => {
      if (!UUID_RE.test(parentId)) return [];

      const rows = await db
        .select({
          request: requestColumns,
          proposer: AUTHOR_PROFILE_COLUMNS,
        })
        .from(table as PgTable)
        .leftJoin(profiles, presentableProfileJoinOn(table.proposerId))
        .where(and(eq(parentIdColumn, parentId), listed))
        .orderBy(desc(table.createdAt));

      return rows as Array<{ request: RequestRow; proposer: AuthorProfile | null }>;
    }
  );

  /**
   * Count pending edit requests for a parent. Read by the detail page to
   * render the "N pending suggestions" badge without materializing the
   * full list.
   */
  const countPendingForParent = cache(async (parentId: string): Promise<number> => {
    if (!UUID_RE.test(parentId)) return 0;
    return countRows(table, and(eq(parentIdColumn, parentId), eq(table.status, 'pending')));
  });

  /**
   * Count all edit requests (any status) for a parent. Used to decide
   * whether to surface a "history" entry point even when no request is
   * currently pending.
   */
  const countForParent = cache(async (parentId: string): Promise<number> => {
    if (!UUID_RE.test(parentId)) return 0;
    return countRows(table, and(eq(parentIdColumn, parentId), listed));
  });

  /**
   * Fetch a single edit request by id. Used by the mutation core to load
   * the row before each transition. No caching — mutations need the
   * freshest read possible.
   */
  async function getById(id: string): Promise<RequestRow | null> {
    if (!UUID_RE.test(id)) return null;
    const [row] = await (columns ? db.select(columns) : db.select())
      .from(table as PgTable)
      .where(eq(table.id, id))
      .limit(1);
    return (row as RequestRow | undefined) ?? null;
  }

  /**
   * Find the viewer's own pending edit request for a parent, if any.
   * Returns the request id (used by the detail page to switch the form
   * CTA between "Suggest" and "View / withdraw") or `null` when the
   * viewer has none pending. Anchors the one-pending-per-(parent,
   * proposer) invariant the mutation layer enforces.
   */
  const getViewerPendingForParent = cache(
    async (parentId: string, viewerId: string | null): Promise<string | null> => {
      if (!viewerId) return null;
      if (!UUID_RE.test(parentId) || !UUID_RE.test(viewerId)) return null;

      const [row] = await db
        .select({ id: table.id })
        .from(table as PgTable)
        .where(
          and(
            eq(parentIdColumn, parentId),
            eq(table.proposerId, viewerId),
            eq(table.status, 'pending')
          )
        )
        .limit(1);

      return (row?.id as string | undefined) ?? null;
    }
  );

  return {
    listForParent,
    countPendingForParent,
    countForParent,
    getById,
    getViewerPendingForParent,
  };
}
