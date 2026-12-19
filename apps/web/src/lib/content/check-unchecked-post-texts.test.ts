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
  checkUncheckedPostTexts,
} from './check-unchecked-post-texts';

/**
 * The run against an in-memory `topic_posts` table. The fake select applies
 * the queue's condition in JS (a row whose recorded hash is not the SHA-256
 * of its text); the fake UPDATE renders the real Drizzle predicate and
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
  deletedAt: Date | null;
};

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

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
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
                        (p) => p.deletedAt === null && p.contentCheckHash !== sha256(p.content)
                      )
                      .slice(0, n)
                      .map((p) => ({ id: p.id, content: p.content }))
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
        where: (predicate: SQL) => ({
          returning: () => {
            state.updateSets.push(values);
            const { params } = dialect.sqlToQuery(predicate);
            const [id, content] = params;
            const hit = state.posts.filter((p) => p.id === id && p.content === content);
            for (const p of hit) {
              // The real SET computes the hash of the row's text in Postgres.
              p.contentCheckHash = sha256(p.content);
              p.contentCheckVerdict = values.contentCheckVerdict as string;
            }
            return Promise.resolve(hit.map((p) => ({ id: p.id })));
          },
        }),
      }),
    }),
  },
}));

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
    expect(Sentry.captureMessage).toHaveBeenCalledWith('text-check-flagged', {
      level: 'warning',
      extra: { flagged: 1, checked: 2 },
    });
    expect(JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls)).not.toMatch(
      /p1|p2|rude|INSULTS/
    );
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
    expect(last.contentCheckVerdict).toBe('passed');
    expect(captureError).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('text-check-cron-failed', {
      level: 'warning',
      extra: { failed: 2, checked: 3 },
    });
  });

  it('queues live posts whose verdict is not for the current text, oldest first', async () => {
    await checkUncheckedPostTexts();

    expect(state.selectWhere).toContain('"topic_posts"."deleted_at" is null');
    expect(state.selectWhere).toContain(
      `"topic_posts"."content_check_hash" IS DISTINCT FROM encode(sha256(convert_to("topic_posts"."content", 'UTF8')), 'hex')`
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
