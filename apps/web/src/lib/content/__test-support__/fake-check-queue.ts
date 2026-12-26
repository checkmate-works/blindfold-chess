import { type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { createHash } from 'node:crypto';

import { TEXT_CHECK_RETRY_AFTER_HOURS } from '@/lib/content/text-check-queue';

/**
 * An in-memory table for the unit tests of a text check job, standing in for
 * `db`.
 *
 * The fake select applies the job's queue condition in JS (a row of the
 * job's population whose recorded hash is not the SHA-256 of its judged
 * text, and that has not failed within the back-off, narrowed to some rows
 * when the predicate says so) and records the real Drizzle predicate, order
 * and limit, which the tests assert on. The fake UPDATE applies only when
 * both the id and the judged text it binds match the row, as the real
 * guarded UPDATE does. What Postgres itself does with the hash is covered by
 * each job's `.db.test.ts`.
 */

/** The check's columns, which every checked table has. */
export type FakeCheckedRow = {
  id: string;
  contentCheckHash: string | null;
  contentCheckVerdict: string | null;
  contentCheckCategories: string[] | null;
  contentCheckFailedAt: Date | null;
};

type RenderedQuery = { sql: string; params: unknown[] };

export type FakeCheckQueueOptions<Row extends FakeCheckedRow> = {
  /** The id column as Drizzle renders it, e.g. `"chunks"."id"`. */
  idColumnSql: string;
  /** The text the job judges for a row: what its `…TextSql()` yields in Postgres. */
  judgedText: (row: Row) => string;
  /** The job's population (`check-population.ts`), in JS. */
  inPopulation: (row: Row) => boolean;
  /**
   * A narrowing other than `<id column> = $n`, which is recognised without
   * this: returns the row filter the rendered predicate asks for, or
   * `undefined` when it asks for none.
   */
  narrowing?: (query: RenderedQuery) => ((row: Row) => boolean) | undefined;
};

const RETRY_AFTER_MS = TEXT_CHECK_RETRY_AFTER_HOURS * 60 * 60 * 1000;

/** The SHA-256 (hex) of `text`, as Postgres computes it for a stored text. */
export const sha256Hex = (text: string): string =>
  createHash('sha256').update(text, 'utf8').digest('hex');

export function createFakeCheckQueue<Row extends FakeCheckedRow>(
  options: FakeCheckQueueOptions<Row>
) {
  const dialect = new PgDialect();
  const queue = {
    rows: [] as Row[],
    selectCalls: 0,
    /** The last select's WHERE, rendered. */
    selectWhere: '',
    /** The last select's INNER JOIN condition, rendered; empty without a join. */
    selectJoin: '',
    /** When set, the next selects reject with it. */
    selectError: null as Error | null,
    orderBy: [] as string[],
    limit: undefined as number | undefined,
    /** The `.set()` values of every UPDATE, in order. */
    updateSets: [] as Record<string, unknown>[],
    /** Renders a value a job passed to `.set()`, e.g. the hash expression. */
    render: (value: unknown): string => dialect.sqlToQuery(value as SQL).sql,
    reset() {
      queue.rows = [];
      queue.selectCalls = 0;
      queue.selectWhere = '';
      queue.selectJoin = '';
      queue.selectError = null;
      queue.orderBy = [];
      queue.limit = undefined;
      queue.updateSets = [];
    },
    db: undefined as unknown,
  };

  function narrowingOf(query: RenderedQuery): (row: Row) => boolean {
    const custom = options.narrowing?.(query);
    if (custom) return custom;
    const marker = `${options.idColumnSql} = $`;
    const at = query.sql.indexOf(marker);
    if (at === -1) return () => true;
    const position = Number.parseInt(query.sql.slice(at + marker.length), 10);
    const id = query.params[position - 1];
    return (row) => row.id === id;
  }

  const where = (predicate: SQL) => {
    const query = dialect.sqlToQuery(predicate);
    queue.selectWhere = query.sql;
    const narrowed = narrowingOf(query);
    return {
      orderBy: (...columns: SQL[]) => {
        queue.orderBy = columns.map((column) => dialect.sqlToQuery(column).sql);
        return {
          limit: (n: number) => {
            queue.selectCalls++;
            queue.limit = n;
            if (queue.selectError) return Promise.reject(queue.selectError);
            return Promise.resolve(
              queue.rows
                .filter(
                  (row) =>
                    narrowed(row) &&
                    options.inPopulation(row) &&
                    row.contentCheckHash !== sha256Hex(options.judgedText(row)) &&
                    (row.contentCheckFailedAt === null ||
                      row.contentCheckFailedAt.getTime() < Date.now() - RETRY_AFTER_MS)
                )
                .slice(0, n)
                .map((row) => ({ id: row.id, text: options.judgedText(row) }))
            );
          },
        };
      },
    };
  };

  const fakeDb = {
    transaction: <T>(run: (tx: unknown) => Promise<T>): Promise<T> => run(fakeDb),
    select: () => ({
      from: () => ({
        innerJoin: (_table: unknown, on: SQL) => {
          queue.selectJoin = dialect.sqlToQuery(on).sql;
          return { where };
        },
        where,
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: (predicate: SQL) => {
          queue.updateSets.push(values);
          const [id, text] = dialect.sqlToQuery(predicate).params;
          const hit = queue.rows.filter((row) => row.id === id && options.judgedText(row) === text);
          for (const row of hit) {
            if ('contentCheckVerdict' in values) {
              row.contentCheckHash = sha256Hex(options.judgedText(row));
              row.contentCheckVerdict = values.contentCheckVerdict as string;
              row.contentCheckCategories = values.contentCheckCategories as string[] | null;
            }
            if ('contentCheckFailedAt' in values) {
              row.contentCheckFailedAt = values.contentCheckFailedAt === null ? null : new Date();
            }
          }
          return Object.assign(Promise.resolve(), {
            returning: () => Promise.resolve(hit.map((row) => ({ id: row.id }))),
          });
        },
      }),
    }),
  };
  queue.db = fakeDb;
  return queue;
}
