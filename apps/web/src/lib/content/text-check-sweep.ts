import { type SQL, and, asc, eq, sql } from 'drizzle-orm';
import 'server-only';

import type { AdminNotificationKind } from '@/lib/admin-notifications/kinds';
import {
  type JudgeTextQueueOptions,
  TEXT_CHECK_BATCH_SIZE,
  type TextCheckQueueReport,
  type TextCheckQueueRow,
  judgeTextQueue,
  textCheckRetryDueSql,
} from '@/lib/content/text-check-queue';
import { textVerdictColumns, writeCheckVerdict } from '@/lib/content/write-check-verdict';
import {
  type articles,
  type chunkEditRequests,
  type chunks,
  db,
  type positionEditRequests,
  type positions,
} from '@/lib/db';

/** The tables whose row holds its own text, its check's columns and an `updated_at`. */
type SweptTable =
  | typeof articles
  | typeof chunkEditRequests
  | typeof chunks
  | typeof positionEditRequests
  | typeof positions;

type TextCheckSweepOptions = {
  table: SweptTable;
  /** The rows the job judges at all (`check-population.ts`). */
  population: () => SQL | undefined;
  /** The judged text of a row, and the hash of that same text. */
  text: () => SQL<string>;
  textHash: () => SQL;
  /** What asks the admins to look at a flagged row. */
  flaggedKind: AdminNotificationKind;
  warnings: JudgeTextQueueOptions<TextCheckQueueRow>['warnings'];
  /** Rows judged per run, when not {@link TEXT_CHECK_BATCH_SIZE}. */
  batchSize?: number;
  /** What judges one text, when not `checkText`. */
  check?: JudgeTextQueueOptions<TextCheckQueueRow>['check'];
};

/**
 * The text check of a table whose judged text is made of the row's own
 * columns: judges the head of its queue, oldest first, narrowed by `only`
 * when given, and records each verdict.
 *
 * A row is in the queue while the recorded hash is not the one of its text
 * and it is not backing off after a failure. Both UPDATEs write only while
 * the row still has the text that was judged, so a verdict never lands on a
 * text nobody judged. They set `updated_at` to itself, because Drizzle
 * refreshes it on every UPDATE it builds unless the column is set, and a
 * check is not an edit.
 *
 * The jobs of games, game comments, posts, bios and the edit history keep
 * their own queries: their rows have no `updated_at`, need a join to be
 * selected, have columns of other names, or are judged once whatever their
 * hash.
 */
export function textCheckSweep({
  table,
  population,
  text,
  textHash,
  flaggedKind,
  warnings,
  batchSize = TEXT_CHECK_BATCH_SIZE,
  check,
}: TextCheckSweepOptions): (errorLabel: string, only?: SQL) => Promise<TextCheckQueueReport> {
  const sameText = (row: TextCheckQueueRow) =>
    and(eq(table.id, row.id), sql`${text()} = ${row.text}`);

  return async (errorLabel, only) =>
    judgeTextQueue({
      rows: await db
        .select({ id: table.id, text: text() })
        .from(table)
        .where(
          and(
            population(),
            sql`${table.contentCheckHash} IS DISTINCT FROM ${textHash()}`,
            textCheckRetryDueSql(table.contentCheckFailedAt),
            only
          )
        )
        .orderBy(asc(table.createdAt), asc(table.id))
        .limit(batchSize),
      errorLabel,
      warnings,
      check,
      writeFailure: async (row) => {
        await db
          .update(table)
          .set({ contentCheckFailedAt: sql`now()`, updatedAt: sql`${table.updatedAt}` })
          .where(sameText(row));
      },
      writeVerdict: (row, result) =>
        writeCheckVerdict(result.verdict, flaggedKind, (tx) =>
          tx
            .update(table)
            .set({
              contentCheckHash: textHash(),
              ...textVerdictColumns(result),
              updatedAt: sql`${table.updatedAt}`,
            })
            .where(sameText(row))
            .returning({ id: table.id })
        ),
    });
}
