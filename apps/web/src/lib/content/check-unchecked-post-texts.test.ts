import * as Sentry from '@sentry/nextjs';
import { type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TextCheckBudgetExhaustedError, checkText } from '@/lib/content/text-check';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';

import {
  UNCHECKED_POST_TEXT_BATCH_SIZE,
  UNCHECKED_POST_TEXT_MAX_CONSECUTIVE_FAILURES,
  UNCHECKED_POST_TEXT_RETRY_AFTER_HOURS,
  checkUncheckedPostTexts,
} from './check-unchecked-post-texts';

/**
 * The run against an in-memory `topic_posts` table. The fake select applies
 * the queue's condition in JS (a row whose recorded hash is not the SHA-256
 * of its text, and that has not failed within the back-off); the fake
 * UPDATE (of a verdict or of a failure) renders the real Drizzle predicate and
 * applies it only when both the id and the text it binds match the row,
 * which is what lets the edited-while-judged case be observed rather than
 * asserted on the SQL text. What Postgres actually does with the hash is
 * covered by the `.db.test.ts` beside this file.
 */

type PostRow = {
  id: string;
  content: string;
  contentCheckHash: string | null;
  contentCheckVerdict: string | null;
  contentCheckCategories: string[] | null;
  contentCheckFailedAt: Date | null;
  deletedAt: Date | null;
};

const RETRY_AFTER_MS = UNCHECKED_POST_TEXT_RETRY_AFTER_HOURS * 60 * 60 * 1000;

const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

const state: {
  posts: PostRow[];
  selectCalls: number;
  selectWhere: string;
  orderBy: string[];
  limit: number | undefined;
  updateSets: Record<string, unknown>[];
} = {
  posts: [],
  selectCalls: 0,
  selectWhere: '',
  orderBy: [],
  limit: undefined,
  updateSets: [],
};

const dialect = new PgDialect();

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@/lib/db', async () => {
  const fakeDb = {
    // A verdict and its notification share a transaction; the fake runs the
    // callback against the same in-memory table.
    transaction: <T>(run: (tx: unknown) => Promise<T>): Promise<T> => run(fakeDb),
    select: () => ({
      from: () => ({
        where: (predicate: SQL) => {
          state.selectWhere = dialect.sqlToQuery(predicate).sql;
          return {
            orderBy: (...columns: SQL[]) => {
              state.orderBy = columns.map((c) => dialect.sqlToQuery(c).sql);
              return {
                limit: (n: number) => {
                  state.selectCalls++;
                  state.limit = n;
                  return Promise.resolve(
                    state.posts
                      .filter(
                        (p) =>
                          p.deletedAt === null &&
                          p.contentCheckHash !== sha256(p.content) &&
                          (p.contentCheckFailedAt === null ||
                            p.contentCheckFailedAt.getTime() < Date.now() - RETRY_AFTER_MS)
                      )
                      .slice(0, n)
                      .map((p) => ({ id: p.id, text: p.content }))
                  );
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
          state.updateSets.push(values);
          const { params } = dialect.sqlToQuery(predicate);
          const [id, content] = params;
          const hit = state.posts.filter((p) => p.id === id && p.content === content);
          for (const p of hit) {
            if ('contentCheckVerdict' in values) {
              // The real SET computes the hash of the row's text in Postgres.
              p.contentCheckHash = sha256(p.content);
              p.contentCheckVerdict = values.contentCheckVerdict as string;
              p.contentCheckCategories = values.contentCheckCategories as string[] | null;
            }
            if ('contentCheckFailedAt' in values) {
              // `null`, or Postgres' `now()`.
              p.contentCheckFailedAt = values.contentCheckFailedAt === null ? null : new Date();
            }
          }
          // Awaited as is for a failure, through `returning` for a verdict.
          return Object.assign(Promise.resolve(), {
            returning: () => Promise.resolve(hit.map((p) => ({ id: p.id }))),
          });
        },
      }),
    }),
  };
  return { ...(await actualDbSchema()), db: fakeDb };
});

// Mocked whole: the real check reaches the budget table and the service.
vi.mock('@/lib/content/text-check', () => ({
  checkText: vi.fn(),
  TextCheckBudgetExhaustedError: class TextCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@/lib/sentry/capture-error', () => ({ captureError: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }));

const check = vi.mocked(checkText);

function addPost(id: string, overrides: Partial<PostRow> = {}): PostRow {
  const row: PostRow = {
    id,
    content: `text of ${id}`,
    contentCheckHash: null,
    contentCheckVerdict: null,
    contentCheckCategories: null,
    contentCheckFailedAt: null,
    deletedAt: null,
    ...overrides,
  };
  state.posts.push(row);
  return row;
}

describe('checkUncheckedPostTexts', () => {
  beforeEach(() => {
    state.posts = [];
    state.selectCalls = 0;
    state.selectWhere = '';
    state.orderBy = [];
    state.limit = undefined;
    state.updateSets = [];
    check.mockReset();
    vi.mocked(captureError).mockReset();
    vi.mocked(Sentry.captureMessage).mockReset();
  });

  it('ends after the one query when no post is unchecked', async () => {
    addPost('checked', {
      content: 'hello',
      contentCheckHash: sha256('hello'),
      contentCheckVerdict: 'passed',
    });

    expect(await checkUncheckedPostTexts()).toEqual({
      checked: 0,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(state.selectCalls).toBe(1);
    expect(check).not.toHaveBeenCalled();
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('records passed against the text that was judged, without moving updated_at', async () => {
    const row = addPost('p1');
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedPostTexts()).toEqual({
      checked: 1,
      passed: 1,
      flagged: 0,
      failed: 0,
    });
    expect(check).toHaveBeenCalledWith('text of p1');
    expect(row).toMatchObject({
      contentCheckHash: sha256(row.content),
      contentCheckVerdict: 'passed',
    });
    const set = state.updateSets[0]!;
    expect(dialect.sqlToQuery(set.contentCheckHash as SQL).sql).toBe(
      `encode(sha256(convert_to("topic_posts"."content", 'UTF8')), 'hex')`
    );
    expect(set.updatedAt).not.toBeInstanceOf(Date);
    expect(dialect.sqlToQuery(set.updatedAt as SQL).sql).toBe('"topic_posts"."updated_at"');
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('records flagged without deleting the post, and warns in Sentry with counts only', async () => {
    const row = addPost('p1', { content: 'something rude' });
    addPost('p2');
    check
      .mockResolvedValueOnce({ verdict: 'flagged', categories: ['INSULTS'] })
      .mockResolvedValueOnce({ verdict: 'passed' });

    expect(await checkUncheckedPostTexts()).toEqual({
      checked: 2,
      passed: 1,
      flagged: 1,
      failed: 0,
    });
    expect(row).toMatchObject({
      content: 'something rude',
      contentCheckVerdict: 'flagged',
      deletedAt: null,
    });
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    // One notification for the admin inbox per flagged post, naming the kind only.
    expect(notifyAdmins.mock.calls.map((call) => call[1])).toEqual([{ kind: 'post_text_flagged' }]);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('text-check-flagged', {
      level: 'warning',
      extra: { flagged: 1, checked: 2 },
    });
    expect(JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls)).not.toMatch(
      /p1|p2|rude|INSULTS/
    );
  });

  it('stores the categories with a flagged verdict, and clears them when the edited text passes', async () => {
    const row = addPost('p1', { content: 'old text' });
    check.mockResolvedValueOnce({ verdict: 'flagged', categories: ['INSULTS', 'HATE'] });
    await checkUncheckedPostTexts();
    expect(row).toMatchObject({
      contentCheckVerdict: 'flagged',
      contentCheckCategories: ['INSULTS', 'HATE'],
    });

    row.content = 'edited text';
    check.mockResolvedValueOnce({ verdict: 'passed' });
    await checkUncheckedPostTexts();
    expect(row).toMatchObject({ contentCheckVerdict: 'passed', contentCheckCategories: null });
  });

  it('does not write the verdict when the post was edited while it was being judged', async () => {
    const row = addPost('p1', { content: 'before' });
    check.mockImplementation(async () => {
      row.content = 'after';
      return { verdict: 'passed' };
    });

    expect(await checkUncheckedPostTexts()).toEqual({
      checked: 1,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(row).toMatchObject({ contentCheckHash: null, contentCheckVerdict: null });
  });

  it('re-checks a post whose verdict was recorded for an earlier text', async () => {
    const row = addPost('p1', {
      content: 'edited text',
      contentCheckHash: sha256('original text'),
      contentCheckVerdict: 'passed',
    });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['HATE'] });

    await checkUncheckedPostTexts();

    expect(check).toHaveBeenCalledWith('edited text');
    expect(row).toMatchObject({
      contentCheckHash: sha256('edited text'),
      contentCheckVerdict: 'flagged',
    });
  });

  it('stops without writing anything when production is missing the check configuration (unconfigured)', async () => {
    const rows = [addPost('p1'), addPost('p2')];
    check.mockResolvedValue({ verdict: 'unconfigured' });

    expect(await checkUncheckedPostTexts()).toEqual({
      checked: 0,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(check).toHaveBeenCalledTimes(1);
    for (const row of rows)
      expect(row).toMatchObject({ contentCheckHash: null, contentCheckVerdict: null });
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
    expect(captureError).not.toHaveBeenCalled();
  });

  it('stops the run when the daily budget is spent, counting nothing as failed and raising nothing of its own', async () => {
    addPost('p1');
    const second = addPost('p2');
    addPost('p3');
    check
      .mockResolvedValueOnce({ verdict: 'passed' })
      .mockRejectedValueOnce(new TextCheckBudgetExhaustedError());

    expect(await checkUncheckedPostTexts()).toEqual({
      checked: 1,
      passed: 1,
      flagged: 0,
      failed: 0,
    });
    expect(check).toHaveBeenCalledTimes(2);
    expect(second.contentCheckVerdict).toBeNull();
    expect(captureError).not.toHaveBeenCalled();
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('counts a check that throws as failed, reports the error once, goes on to the next row, and warns with counts only', async () => {
    const first = addPost('p1');
    addPost('p2');
    const last = addPost('p3');
    check
      .mockRejectedValueOnce(new Error('timeout'))
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ verdict: 'passed' });

    expect(await checkUncheckedPostTexts()).toEqual({
      checked: 3,
      passed: 1,
      flagged: 0,
      failed: 2,
    });
    expect(first.contentCheckVerdict).toBeNull();
    expect(first.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(last.contentCheckVerdict).toBe('passed');
    expect(captureError).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('text-check-cron-failed', {
      level: 'warning',
      extra: { failed: 2, checked: 3 },
    });
  });

  it('marks a row the check failed on, without moving updated_at, so it leaves the queue for a while', async () => {
    const failing = addPost('p1');
    check.mockRejectedValueOnce(new Error('input rejected'));

    await checkUncheckedPostTexts();

    expect(failing.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(failing.contentCheckVerdict).toBeNull();
    const set = state.updateSets[0]!;
    expect(dialect.sqlToQuery(set.contentCheckFailedAt as SQL).sql).toBe('now()');
    expect(dialect.sqlToQuery(set.updatedAt as SQL).sql).toBe('"topic_posts"."updated_at"');
    expect(set).not.toHaveProperty('contentCheckVerdict');

    // The next run skips it and finds nothing else.
    check.mockClear();
    await checkUncheckedPostTexts();
    expect(check).not.toHaveBeenCalled();
  });

  it('does not mark a failed row whose text was edited while it was being judged', async () => {
    const row = addPost('p1', { content: 'before' });
    check.mockImplementation(async () => {
      row.content = 'after';
      throw new Error('timeout');
    });

    await checkUncheckedPostTexts();

    expect(row.contentCheckFailedAt).toBeNull();
  });

  it('takes a failed row back once the back-off has passed', async () => {
    const row = addPost('p1', {
      contentCheckFailedAt: new Date(Date.now() - RETRY_AFTER_MS - 1000),
    });
    addPost('p2', { contentCheckFailedAt: new Date(Date.now() - RETRY_AFTER_MS + 60_000) });
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedPostTexts()).toMatchObject({ checked: 1, passed: 1 });
    expect(check).toHaveBeenCalledWith(row.content);
  });

  it('clears the failure mark when it writes a verdict', async () => {
    const row = addPost('p1', {
      contentCheckFailedAt: new Date(Date.now() - RETRY_AFTER_MS - 1000),
    });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['HATE'] });

    await checkUncheckedPostTexts();

    expect(state.updateSets[0]).toMatchObject({ contentCheckFailedAt: null });
    expect(row).toMatchObject({ contentCheckVerdict: 'flagged', contentCheckFailedAt: null });
  });

  it(`stops the run after ${UNCHECKED_POST_TEXT_MAX_CONSECUTIVE_FAILURES} failures in a row, leaving the rest unattempted`, async () => {
    for (let i = 0; i < 6; i++) addPost(`p${i}`);
    check.mockRejectedValue(new Error('service unavailable'));

    expect(await checkUncheckedPostTexts()).toEqual({
      checked: UNCHECKED_POST_TEXT_MAX_CONSECUTIVE_FAILURES,
      passed: 0,
      flagged: 0,
      failed: UNCHECKED_POST_TEXT_MAX_CONSECUTIVE_FAILURES,
    });
    expect(check).toHaveBeenCalledTimes(UNCHECKED_POST_TEXT_MAX_CONSECUTIVE_FAILURES);
    expect(state.posts.slice(3).every((p) => p.contentCheckFailedAt === null)).toBe(true);
    expect(captureError).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('text-check-cron-failed', {
      level: 'warning',
      extra: { failed: 3, checked: 3 },
    });
  });

  it('counts only failures in a row: a verdict between them starts the count again', async () => {
    for (let i = 0; i < 6; i++) addPost(`p${i}`);
    const timeout = new Error('timeout');
    check
      .mockRejectedValueOnce(timeout)
      .mockRejectedValueOnce(timeout)
      .mockResolvedValueOnce({ verdict: 'passed' })
      .mockRejectedValueOnce(timeout)
      .mockRejectedValueOnce(timeout)
      .mockResolvedValueOnce({ verdict: 'passed' });

    expect(await checkUncheckedPostTexts()).toEqual({
      checked: 6,
      passed: 2,
      flagged: 0,
      failed: 4,
    });
  });

  it('queues live posts whose verdict is not for the current text, oldest first', async () => {
    await checkUncheckedPostTexts();

    expect(state.selectWhere).toContain('"topic_posts"."deleted_at" is null');
    expect(state.selectWhere).toContain(
      `"topic_posts"."content_check_hash" IS DISTINCT FROM encode(sha256(convert_to("topic_posts"."content", 'UTF8')), 'hex')`
    );
    expect(state.selectWhere).toContain(
      '("topic_posts"."content_check_failed_at" IS NULL OR "topic_posts"."content_check_failed_at" < now() - make_interval(hours => $1))'
    );
    expect(state.selectWhere).not.toContain('topic_type');
    expect(state.orderBy).toEqual(['"topic_posts"."created_at" asc', '"topic_posts"."id" asc']);
  });

  it(`takes at most ${UNCHECKED_POST_TEXT_BATCH_SIZE} rows per run`, async () => {
    for (let i = 0; i < UNCHECKED_POST_TEXT_BATCH_SIZE + 5; i++) addPost(`p${i}`);
    check.mockResolvedValue({ verdict: 'passed' });

    const report = await checkUncheckedPostTexts();

    expect(state.limit).toBe(UNCHECKED_POST_TEXT_BATCH_SIZE);
    expect(report.checked).toBe(UNCHECKED_POST_TEXT_BATCH_SIZE);
  });
});
