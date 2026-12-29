import * as Sentry from '@sentry/nextjs';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import { TEXT_CHECK_BATCH_SIZE, TextCheckFailure } from '@/lib/content/text-check-queue';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { problemRevisionTextSql } from '@/lib/db/schema';
import { captureError } from '@/lib/sentry/capture-error';

import {
  checkProblemRevisionTextsNow,
  checkUncheckedProblemRevisionTexts,
} from './check-unchecked-problem-revision-texts';

/**
 * The run against an in-memory `position_content_revisions` table. It is not
 * the shared `fake-check-queue.ts`, which models a verdict bound to the hash
 * of an editable text: a row here is never edited, so the queue condition
 * and the guard of the UPDATEs are "has no verdict yet". The fake applies
 * them in JS and records the real predicate, order and limit; what Postgres
 * does with them is covered by the `.db.test.ts`. The back-off, stopping and
 * budget rules are `judgeTextQueue`'s, covered by the post job's tests.
 */

type RevisionRow = {
  id: string;
  positionId: string;
  text: string;
  contentCheckVerdict: string | null;
  contentCheckCategories: string[] | null;
  contentCheckFailedAt: Date | null;
};

const table = vi.hoisted(() => ({
  rows: [] as unknown[],
  selectWhere: '',
  selectError: null as Error | null,
  orderBy: [] as string[],
  limit: undefined as number | undefined,
  updateSets: [] as Record<string, unknown>[],
  updateWheres: [] as string[],
}));
const rows = table.rows as RevisionRow[];

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@/lib/db', async () => {
  const dialect = new PgDialect();
  const render = (value: SQL) => dialect.sqlToQuery(value);
  /** The parameter `column` is compared with, when the predicate names it. */
  const boundTo = (query: { sql: string; params: unknown[] }, column: string): unknown => {
    const match = new RegExp(`"position_content_revisions"\\."${column}" = \\$(\\d+)`).exec(
      query.sql
    );
    return match ? query.params[Number(match[1]) - 1] : undefined;
  };
  const fakeDb = {
    transaction: <T>(run: (tx: unknown) => Promise<T>): Promise<T> => run(fakeDb),
    select: () => ({
      from: () => ({
        where: (predicate: SQL) => {
          const query = render(predicate);
          table.selectWhere = query.sql;
          const positionId = boundTo(query, 'position_id');
          return {
            orderBy: (...columns: SQL[]) => {
              table.orderBy = columns.map((column) => render(column).sql);
              return {
                limit: async (n: number) => {
                  table.limit = n;
                  if (table.selectError) throw table.selectError;
                  return (table.rows as RevisionRow[])
                    .filter(
                      (row) =>
                        row.contentCheckVerdict === null &&
                        row.contentCheckFailedAt === null &&
                        (positionId === undefined || row.positionId === positionId)
                    )
                    .slice(0, n)
                    .map(({ id, text }) => ({ id, text }));
                },
              };
            },
          };
        },
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: (predicate: SQL) => {
          const query = render(predicate);
          table.updateSets.push(values);
          table.updateWheres.push(query.sql);
          const id = boundTo(query, 'id');
          const hit = (table.rows as RevisionRow[]).filter(
            (row) => row.id === id && row.contentCheckVerdict === null
          );
          for (const row of hit) {
            if ('contentCheckVerdict' in values) {
              row.contentCheckVerdict = values.contentCheckVerdict as string;
              row.contentCheckCategories = values.contentCheckCategories as string[] | null;
            }
            row.contentCheckFailedAt = values.contentCheckFailedAt === null ? null : new Date();
          }
          return Object.assign(Promise.resolve(), {
            returning: () => Promise.resolve(hit.map((row) => ({ id: row.id }))),
          });
        },
      }),
    }),
  };
  return { ...(await actualDbSchema()), db: fakeDb };
});

vi.mock('@/lib/content/text-check', () => ({
  checkText: vi.fn(),
  TextCheckBudgetExhaustedError: class TextCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@/lib/sentry/capture-error');
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }));

const check = vi.mocked(checkText);

function addRevision(id: string, overrides: Partial<RevisionRow> = {}): RevisionRow {
  const row: RevisionRow = {
    id,
    positionId: `problem-of-${id}`,
    text: `text of ${id}`,
    contentCheckVerdict: null,
    contentCheckCategories: null,
    contentCheckFailedAt: null,
    ...overrides,
  };
  rows.push(row);
  return row;
}

const UNCHECKED_GUARD =
  '("position_content_revisions"."id" = $1 and "position_content_revisions"."content_check_verdict" is null)';

beforeEach(() => {
  rows.length = 0;
  table.selectWhere = '';
  table.selectError = null;
  table.orderBy = [];
  table.limit = undefined;
  table.updateSets = [];
  table.updateWheres = [];
  check.mockReset();
  notifyAdmins.mockReset();
  vi.mocked(captureError).mockReset();
  vi.mocked(Sentry.captureMessage).mockReset();
});

describe('checkUncheckedProblemRevisionTexts', () => {
  it('does not judge again a row that has a verdict, passed or flagged', async () => {
    addRevision('passed', { contentCheckVerdict: 'passed' });
    addRevision('flagged', { contentCheckVerdict: 'flagged' });

    expect(await checkUncheckedProblemRevisionTexts()).toEqual({
      checked: 0,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(check).not.toHaveBeenCalled();
  });

  it("records passed on the row, setting only the check's own columns", async () => {
    const row = addRevision('r1', { text: 'old title\nnew title' });
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedProblemRevisionTexts()).toEqual({
      checked: 1,
      passed: 1,
      flagged: 0,
      failed: 0,
    });
    expect(check).toHaveBeenCalledExactlyOnceWith('old title\nnew title');
    expect(row).toMatchObject({ contentCheckVerdict: 'passed', contentCheckCategories: null });
    expect(table.updateSets).toEqual([
      { contentCheckVerdict: 'passed', contentCheckCategories: null, contentCheckFailedAt: null },
    ]);
    expect(notifyAdmins).not.toHaveBeenCalled();
  });

  it('records flagged with its categories, notifies the admin inbox, and warns in Sentry with counts only', async () => {
    const row = addRevision('r1', { text: 'something rude' });
    addRevision('r2');
    check
      .mockResolvedValueOnce({ verdict: 'flagged', categories: ['INSULTS'] })
      .mockResolvedValueOnce({ verdict: 'passed' });

    expect(await checkUncheckedProblemRevisionTexts()).toEqual({
      checked: 2,
      passed: 1,
      flagged: 1,
      failed: 0,
    });
    expect(row).toMatchObject({
      contentCheckVerdict: 'flagged',
      contentCheckCategories: ['INSULTS'],
    });
    expect(notifyAdmins.mock.calls.map((call) => call[1])).toEqual([
      { kind: 'problem_revision_text_flagged' },
    ]);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('problem-revision-text-check-flagged', {
      level: 'warning',
      extra: { flagged: 1, checked: 2 },
    });
    expect(JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls)).not.toMatch(
      /r1|r2|rude|INSULTS|problem-of/
    );
  });

  it('neither overwrites nor notifies a second time when another run judged the row meanwhile', async () => {
    const row = addRevision('r1');
    check.mockImplementation(async () => {
      row.contentCheckVerdict = 'passed';
      return { verdict: 'flagged', categories: ['INSULTS'] };
    });

    expect(await checkUncheckedProblemRevisionTexts()).toEqual({
      checked: 1,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(row).toMatchObject({ contentCheckVerdict: 'passed', contentCheckCategories: null });
    expect(table.updateWheres).toEqual([UNCHECKED_GUARD]);
    expect(notifyAdmins).not.toHaveBeenCalled();
  });

  it('marks a row the check failed on with the failure time and warns with counts only', async () => {
    const row = addRevision('r1');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedProblemRevisionTexts()).toMatchObject({ checked: 1, failed: 1 });
    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
    expect(Object.keys(table.updateSets[0]!)).toEqual(['contentCheckFailedAt']);
    expect(table.updateWheres).toEqual([UNCHECKED_GUARD]);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('problem-revision-text-check-cron-failed', {
      level: 'warning',
      extra: { failed: 1, checked: 1 },
    });
  });

  it('queues the rows that hold text and whose problem is live, of a checked kind and has an author, oldest first', async () => {
    await checkUncheckedProblemRevisionTexts();

    const where = table.selectWhere;
    expect(where).toContain(`${new PgDialect().sqlToQuery(problemRevisionTextSql()).sql} <> ''`);
    expect(where).toContain(
      'exists (select 1 from "positions" where "positions"."id" = "position_content_revisions"."position_id" and ("positions"."type" in ($1, $2) and "positions"."deleted_at" is null and "positions"."user_id" is not null))'
    );
    expect(where).toContain('"position_content_revisions"."content_check_verdict" is null');
    expect(where).toContain('"position_content_revisions"."content_check_failed_at" IS NULL OR');
    expect(table.orderBy).toEqual([
      '"position_content_revisions"."created_at" asc',
      '"position_content_revisions"."id" asc',
    ]);
  });

  it(`takes at most ${TEXT_CHECK_BATCH_SIZE} rows per run`, async () => {
    for (let i = 0; i < TEXT_CHECK_BATCH_SIZE + 5; i++) addRevision(`r${i}`);
    check.mockResolvedValue({ verdict: 'passed' });

    const report = await checkUncheckedProblemRevisionTexts();

    expect(table.limit).toBe(TEXT_CHECK_BATCH_SIZE);
    expect(report.checked).toBe(TEXT_CHECK_BATCH_SIZE);
  });
});

describe('checkProblemRevisionTextsNow', () => {
  it('judges every unchecked row of the problem it is given and none of another problem', async () => {
    const other = addRevision('other');
    addRevision('judged', { positionId: 'edited', contentCheckVerdict: 'passed' });
    addRevision('first', { positionId: 'edited' });
    addRevision('second', { positionId: 'edited' });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkProblemRevisionTextsNow('edited');

    expect(check.mock.calls).toEqual([['text of first'], ['text of second']]);
    expect(other.contentCheckVerdict).toBeNull();
    // The cron's queue condition, narrowed: a deleted problem is left alone here too.
    expect(table.selectWhere).toContain('"positions"."deleted_at" is null');
  });

  it('does nothing for a problem without history, such as one just created', async () => {
    await checkProblemRevisionTextsNow('new');

    expect(check).not.toHaveBeenCalled();
    expect(table.updateSets).toEqual([]);
  });

  it('records flagged with the same admin notification as the cron', async () => {
    addRevision('r1', { positionId: 'edited' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });

    await checkProblemRevisionTextsNow('edited');

    expect(notifyAdmins.mock.calls.map((call) => call[1])).toEqual([
      { kind: 'problem_revision_text_flagged' },
    ]);
  });

  it('never throws: a database error is reported and nothing is written', async () => {
    addRevision('r1', { positionId: 'edited' });
    table.selectError = new Error('connection reset');

    await expect(checkProblemRevisionTextsNow('edited')).resolves.toBeUndefined();

    expect(captureError).toHaveBeenCalledWith(
      expect.any(TextCheckFailure),
      '[checkProblemRevisionTextsNow] text check failed'
    );
    expect(check).not.toHaveBeenCalled();
  });

  it("reports a failed write without the row's text", async () => {
    addRevision('r1', { positionId: 'edited', text: 'My secret notes' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });
    notifyAdmins.mockRejectedValue(new Error('Failed query: params: My secret notes'));

    await expect(checkProblemRevisionTextsNow('edited')).resolves.toBeUndefined();

    const [reported] = vi.mocked(captureError).mock.calls[0]!;
    expect(reported).toMatchObject({ rowId: 'r1' });
    expect((reported as Error).message).not.toMatch(/My secret/);
  });
});
