import * as Sentry from '@sentry/nextjs';
import { type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import {
  TEXT_CHECK_BATCH_SIZE,
  TEXT_CHECK_RETRY_AFTER_HOURS,
  TextCheckFailure,
} from '@/lib/content/text-check-queue';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';

import {
  checkGameCommentTextNow,
  checkUncheckedGameCommentTexts,
} from './check-unchecked-game-comment-texts';

/**
 * The run against an in-memory `game_comments` table joined to its games.
 * The fake select applies the queue's condition in JS (a live comment on a
 * public, live game whose recorded hash is not the SHA-256 of its body, and
 * that has not failed within the back-off, narrowed to one id when the
 * predicate names one) and records the real Drizzle predicate, which the
 * queue test asserts on; the fake UPDATE applies only when both the id and
 * the judged body it binds match the row. The back-off, stopping and budget
 * rules are `judgeTextQueue`'s and are covered by the post job's tests; what
 * Postgres does with the hash by the `.db.test.ts` beside this file.
 */

type CommentRow = {
  id: string;
  body: string;
  deletedAt: Date | null;
  game: { status: string; deletedAt: Date | null };
  contentCheckHash: string | null;
  contentCheckVerdict: string | null;
  contentCheckCategories: string[] | null;
  contentCheckFailedAt: Date | null;
};

const RETRY_AFTER_MS = TEXT_CHECK_RETRY_AFTER_HOURS * 60 * 60 * 1000;
/** The queue predicate binds `status` and the back-off hours before the one-row id narrowing. */
const QUEUE_PARAM_COUNT = 2;

const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

const state: {
  comments: CommentRow[];
  selectCalls: number;
  selectWhere: string;
  selectJoin: string;
  selectError: Error | null;
  orderBy: string[];
  limit: number | undefined;
  updateSets: Record<string, unknown>[];
} = {
  comments: [],
  selectCalls: 0,
  selectWhere: '',
  selectJoin: '',
  selectError: null,
  orderBy: [],
  limit: undefined,
  updateSets: [],
};

const dialect = new PgDialect();

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@/lib/db', async () => {
  const fakeDb = {
    transaction: <T>(run: (tx: unknown) => Promise<T>): Promise<T> => run(fakeDb),
    select: () => ({
      from: () => ({
        innerJoin: (_table: unknown, on: SQL) => {
          state.selectJoin = dialect.sqlToQuery(on).sql;
          return {
            where: (predicate: SQL) => {
              const query = dialect.sqlToQuery(predicate);
              state.selectWhere = query.sql;
              const onlyId = query.sql.includes(`"game_comments"."id" = $${QUEUE_PARAM_COUNT + 1}`)
                ? query.params[QUEUE_PARAM_COUNT]
                : undefined;
              return {
                orderBy: (...columns: SQL[]) => {
                  state.orderBy = columns.map((c) => dialect.sqlToQuery(c).sql);
                  return {
                    limit: (n: number) => {
                      state.selectCalls++;
                      state.limit = n;
                      if (state.selectError) return Promise.reject(state.selectError);
                      return Promise.resolve(
                        state.comments
                          .filter(
                            (c) =>
                              (onlyId === undefined || c.id === onlyId) &&
                              c.deletedAt === null &&
                              c.game.deletedAt === null &&
                              c.game.status === 'public' &&
                              c.contentCheckHash !== sha256(c.body) &&
                              (c.contentCheckFailedAt === null ||
                                c.contentCheckFailedAt.getTime() < Date.now() - RETRY_AFTER_MS)
                          )
                          .slice(0, n)
                          .map((c) => ({ id: c.id, text: c.body }))
                      );
                    },
                  };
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
          const [id, text] = params;
          const hit = state.comments.filter((c) => c.id === id && c.body === text);
          for (const c of hit) {
            if ('contentCheckVerdict' in values) {
              c.contentCheckHash = sha256(c.body);
              c.contentCheckVerdict = values.contentCheckVerdict as string;
              c.contentCheckCategories = values.contentCheckCategories as string[] | null;
            }
            if ('contentCheckFailedAt' in values) {
              c.contentCheckFailedAt = values.contentCheckFailedAt === null ? null : new Date();
            }
          }
          return Object.assign(Promise.resolve(), {
            returning: () => Promise.resolve(hit.map((c) => ({ id: c.id }))),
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
vi.mock('@/lib/sentry/capture-error', () => ({ captureError: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }));

const check = vi.mocked(checkText);

function addComment(id: string, overrides: Partial<CommentRow> = {}): CommentRow {
  const row: CommentRow = {
    id,
    body: `body of ${id}`,
    deletedAt: null,
    game: { status: 'public', deletedAt: null },
    contentCheckHash: null,
    contentCheckVerdict: null,
    contentCheckCategories: null,
    contentCheckFailedAt: null,
    ...overrides,
  };
  state.comments.push(row);
  return row;
}

const BODY_HASH_SQL = `encode(sha256(convert_to("game_comments"."body", 'UTF8')), 'hex')`;
const UPDATED_AT_UNCHANGED_SQL = '"game_comments"."updated_at"';

function resetState(): void {
  state.comments = [];
  state.selectCalls = 0;
  state.selectWhere = '';
  state.selectJoin = '';
  state.selectError = null;
  state.orderBy = [];
  state.limit = undefined;
  state.updateSets = [];
  check.mockReset();
  notifyAdmins.mockReset();
  vi.mocked(captureError).mockReset();
  vi.mocked(Sentry.captureMessage).mockReset();
}

describe('checkUncheckedGameCommentTexts', () => {
  beforeEach(resetState);

  it('ends after the one query when no comment is unchecked', async () => {
    const c = addComment('checked');
    c.contentCheckHash = sha256(c.body);
    c.contentCheckVerdict = 'passed';

    expect(await checkUncheckedGameCommentTexts()).toEqual({
      checked: 0,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(state.selectCalls).toBe(1);
    expect(check).not.toHaveBeenCalled();
  });

  it('judges the body and records passed against its hash, without moving updated_at', async () => {
    const row = addComment('c1', { body: 'Nice Ruy Lopez' });
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedGameCommentTexts()).toEqual({
      checked: 1,
      passed: 1,
      flagged: 0,
      failed: 0,
    });
    expect(check).toHaveBeenCalledWith('Nice Ruy Lopez');
    expect(row).toMatchObject({
      contentCheckHash: sha256('Nice Ruy Lopez'),
      contentCheckVerdict: 'passed',
    });
    const set = state.updateSets[0]!;
    // The check columns, and `updated_at` set to itself: a moved
    // `updated_at` would label the comment "(edited)".
    expect(Object.keys(set).sort()).toEqual([
      'contentCheckCategories',
      'contentCheckFailedAt',
      'contentCheckHash',
      'contentCheckVerdict',
      'updatedAt',
    ]);
    expect(dialect.sqlToQuery(set.contentCheckHash as SQL).sql).toBe(BODY_HASH_SQL);
    expect(dialect.sqlToQuery(set.updatedAt as SQL).sql).toBe(UPDATED_AT_UNCHANGED_SQL);
    expect(notifyAdmins).not.toHaveBeenCalled();
  });

  it('records flagged without removing the comment, notifies the admin inbox, and warns in Sentry with counts only', async () => {
    const row = addComment('c1', { body: 'something rude' });
    addComment('c2');
    check
      .mockResolvedValueOnce({ verdict: 'flagged', categories: ['INSULTS'] })
      .mockResolvedValueOnce({ verdict: 'passed' });

    expect(await checkUncheckedGameCommentTexts()).toEqual({
      checked: 2,
      passed: 1,
      flagged: 1,
      failed: 0,
    });
    expect(row).toMatchObject({ contentCheckVerdict: 'flagged', deletedAt: null });
    expect(notifyAdmins.mock.calls.map((call) => call[1])).toEqual([
      { kind: 'game_comment_text_flagged' },
    ]);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('game-comment-text-check-flagged', {
      level: 'warning',
      extra: { flagged: 1, checked: 2 },
    });
    expect(JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls)).not.toMatch(
      /c1|c2|rude|INSULTS/
    );
  });

  it('does not write the verdict when the comment was edited while it was being judged', async () => {
    const row = addComment('c1', { body: 'before' });
    check.mockImplementation(async () => {
      row.body = 'after';
      return { verdict: 'passed' };
    });

    expect(await checkUncheckedGameCommentTexts()).toEqual({
      checked: 1,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(row.contentCheckHash).toBeNull();
    expect(row.contentCheckVerdict).toBeNull();
  });

  it('stores the categories with a flagged verdict, and clears them when the edited text passes', async () => {
    const row = addComment('c1', { body: 'old body' });
    check.mockResolvedValueOnce({ verdict: 'flagged', categories: ['INSULTS', 'HATE'] });
    await checkUncheckedGameCommentTexts();
    expect(row).toMatchObject({
      contentCheckVerdict: 'flagged',
      contentCheckCategories: ['INSULTS', 'HATE'],
    });

    row.body = 'edited body';
    check.mockResolvedValueOnce({ verdict: 'passed' });
    await checkUncheckedGameCommentTexts();
    expect(row).toMatchObject({ contentCheckVerdict: 'passed', contentCheckCategories: null });
  });

  it('re-checks a comment whose verdict was recorded for an earlier body', async () => {
    const row = addComment('c1', { body: 'old body' });
    row.contentCheckHash = sha256(row.body);
    row.contentCheckVerdict = 'passed';
    row.body = 'edited body';
    check.mockResolvedValue({ verdict: 'flagged', categories: ['HATE'] });

    expect(await checkUncheckedGameCommentTexts()).toMatchObject({ checked: 1, flagged: 1 });
    expect(check).toHaveBeenCalledWith('edited body');
    expect(row.contentCheckHash).toBe(sha256('edited body'));
  });

  it('marks a comment the check failed on with the failure time only, keeping updated_at, and warns with counts only', async () => {
    const row = addComment('c1');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedGameCommentTexts()).toMatchObject({ checked: 1, failed: 1 });
    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
    const set = state.updateSets[0]!;
    expect(Object.keys(set).sort()).toEqual(['contentCheckFailedAt', 'updatedAt']);
    expect(dialect.sqlToQuery(set.updatedAt as SQL).sql).toBe(UPDATED_AT_UNCHANGED_SQL);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('game-comment-text-check-cron-failed', {
      level: 'warning',
      extra: { failed: 1, checked: 1 },
    });
  });

  it('clears the failure mark when it writes a verdict', async () => {
    const row = addComment('c1', {
      contentCheckFailedAt: new Date(Date.now() - RETRY_AFTER_MS - 60_000),
    });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkUncheckedGameCommentTexts();

    expect(row.contentCheckFailedAt).toBeNull();
    expect(row.contentCheckVerdict).toBe('passed');
  });

  it('queues live comments on public, live games whose verdict is not for the current body, oldest first', async () => {
    await checkUncheckedGameCommentTexts();

    expect(state.selectJoin).toBe('"games"."id" = "game_comments"."game_id"');
    // A deleted comment, and any comment on a deleted or non-public game, is not judged.
    expect(state.selectWhere).toContain('"game_comments"."deleted_at" is null');
    expect(state.selectWhere).toContain('"games"."deleted_at" is null');
    expect(state.selectWhere).toContain('"games"."status" = $1');
    expect(state.selectWhere).toContain(
      `"game_comments"."content_check_hash" IS DISTINCT FROM ${BODY_HASH_SQL}`
    );
    expect(state.selectWhere).toContain(
      '("game_comments"."content_check_failed_at" IS NULL OR "game_comments"."content_check_failed_at" < now() - make_interval(hours => $2))'
    );
    expect(state.orderBy).toEqual(['"game_comments"."created_at" asc', '"game_comments"."id" asc']);
  });

  it('leaves out deleted comments and comments on games that are deleted or not public', async () => {
    addComment('deleted', { deletedAt: new Date() });
    addComment('on-deleted-game', { game: { status: 'public', deletedAt: new Date() } });
    addComment('on-private-game', { game: { status: 'private', deletedAt: null } });
    addComment('live');
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedGameCommentTexts()).toMatchObject({ checked: 1, passed: 1 });
    expect(check.mock.calls).toEqual([['body of live']]);
  });

  it(`takes at most ${TEXT_CHECK_BATCH_SIZE} comments per run`, async () => {
    for (let i = 0; i < TEXT_CHECK_BATCH_SIZE + 5; i++) addComment(`c${i}`);
    check.mockResolvedValue({ verdict: 'passed' });

    const report = await checkUncheckedGameCommentTexts();

    expect(state.limit).toBe(TEXT_CHECK_BATCH_SIZE);
    expect(report.checked).toBe(TEXT_CHECK_BATCH_SIZE);
  });
});

describe('checkGameCommentTextNow', () => {
  beforeEach(resetState);

  it('judges only the comment it is given and records the verdict against its hash, as the cron would', async () => {
    addComment('older');
    const row = addComment('written', { body: 'Try Nf3 here' });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkGameCommentTextNow('written');

    expect(check.mock.calls).toEqual([['Try Nf3 here']]);
    expect(row).toMatchObject({
      contentCheckHash: sha256('Try Nf3 here'),
      contentCheckVerdict: 'passed',
    });
    expect(state.comments[0]!.contentCheckVerdict).toBeNull();
    expect(dialect.sqlToQuery(state.updateSets[0]!.updatedAt as SQL).sql).toBe(
      UPDATED_AT_UNCHANGED_SQL
    );
  });

  it("reads the comment through the cron's queue condition, so a deleted, hidden or already judged comment is left alone", async () => {
    addComment('deleted', { deletedAt: new Date() });
    addComment('on-private-game', { game: { status: 'private', deletedAt: null } });
    const judged = addComment('judged');
    judged.contentCheckHash = sha256(judged.body);
    judged.contentCheckVerdict = 'passed';

    for (const id of ['deleted', 'on-private-game', 'judged']) await checkGameCommentTextNow(id);

    expect(check).not.toHaveBeenCalled();
    expect(state.selectWhere).toContain('"game_comments"."deleted_at" is null');
    expect(state.selectWhere).toContain('"games"."status" = $1');
    expect(state.selectWhere).toContain('"game_comments"."content_check_hash" IS DISTINCT FROM');
    expect(state.selectWhere).toContain('"game_comments"."id" = $3');
  });

  it('records flagged with the same admin notification as the cron', async () => {
    addComment('c1', { body: 'something rude' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });

    await checkGameCommentTextNow('c1');

    expect(state.comments[0]).toMatchObject({
      contentCheckVerdict: 'flagged',
      contentCheckCategories: ['INSULTS'],
    });
    expect(notifyAdmins.mock.calls.map((call) => call[1])).toEqual([
      { kind: 'game_comment_text_flagged' },
    ]);
  });

  it('marks the comment with the failure time when the service fails, leaving it for the cron', async () => {
    const row = addComment('c1');
    check.mockRejectedValue(new Error('timed out'));

    await expect(checkGameCommentTextNow('c1')).resolves.toBeUndefined();

    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
  });

  it('never throws: a database error is reported and nothing is written', async () => {
    const row = addComment('c1');
    state.selectError = new Error('connection reset');

    await expect(checkGameCommentTextNow('c1')).resolves.toBeUndefined();

    expect(captureError).toHaveBeenCalledWith(
      expect.any(TextCheckFailure),
      '[checkGameCommentTextNow] text check failed'
    );
    expect(check).not.toHaveBeenCalled();
    expect(row.contentCheckVerdict).toBeNull();
  });

  it("reports a failed write without the comment's body: only the error's kind, SQLSTATE and the row's id", async () => {
    addComment('c1', { body: 'my private remark' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });
    notifyAdmins.mockRejectedValue(
      Object.assign(new Error('Failed query: update ... params: c1,my private remark'), {
        cause: Object.assign(new Error('value my private remark violates'), { code: '23505' }),
      })
    );

    await expect(checkGameCommentTextNow('c1')).resolves.toBeUndefined();

    const [reported] = vi.mocked(captureError).mock.calls[0]!;
    expect(reported).toBeInstanceOf(TextCheckFailure);
    expect(reported).toMatchObject({ errorClass: 'Error', sqlState: '23505', rowId: 'c1' });
    expect((reported as Error).cause).toBeUndefined();
    expect(JSON.stringify(vi.mocked(captureError).mock.calls)).not.toContain('my private remark');
    expect((reported as Error).message).not.toContain('my private remark');
  });

  it('ends a cron run whose write fails with the same body-free failure', async () => {
    addComment('c1', { body: 'my private remark' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });
    notifyAdmins.mockRejectedValue(new Error('params: my private remark'));

    const failure = await checkUncheckedGameCommentTexts().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(TextCheckFailure);
    expect((failure as Error).message).not.toContain('my private remark');
  });
});
