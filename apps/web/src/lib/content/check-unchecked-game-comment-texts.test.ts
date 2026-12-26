import * as Sentry from '@sentry/nextjs';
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
  type FakeCheckedRow,
  type createFakeCheckQueue,
  sha256Hex,
} from './__test-support__/fake-check-queue';
import {
  checkGameCommentTextNow,
  checkUncheckedGameCommentTexts,
} from './check-unchecked-game-comment-texts';

/**
 * The run against an in-memory `game_comments` table joined to its games
 * (`fake-check-queue.ts`).
 * The back-off, stopping and budget rules are `judgeTextQueue`'s and are
 * covered by the post job's tests.
 */

type CommentRow = FakeCheckedRow & {
  body: string;
  deletedAt: Date | null;
  game: { status: string; deletedAt: Date | null };
};

const RETRY_AFTER_MS = TEXT_CHECK_RETRY_AFTER_HOURS * 60 * 60 * 1000;

const fake = vi.hoisted(() => ({
  queue: undefined as unknown as ReturnType<typeof createFakeCheckQueue<CommentRow>>,
}));
const queue = () => fake.queue;

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@/lib/db', async () => {
  const { createFakeCheckQueue: create } = await import('./__test-support__/fake-check-queue');
  fake.queue = create<CommentRow>({
    idColumnSql: '"game_comments"."id"',
    judgedText: (comment) => comment.body,
    inPopulation: (comment) =>
      comment.deletedAt === null &&
      comment.game.deletedAt === null &&
      comment.game.status === 'public',
  });
  return { ...(await actualDbSchema()), db: fake.queue.db };
});

vi.mock('@/lib/content/text-check', () => ({
  checkText: vi.fn(),
  TextCheckBudgetExhaustedError: class TextCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@/lib/sentry/capture-error');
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
  queue().rows.push(row);
  return row;
}

const BODY_HASH_SQL = `encode(sha256(convert_to("game_comments"."body", 'UTF8')), 'hex')`;
const UPDATED_AT_UNCHANGED_SQL = '"game_comments"."updated_at"';

function resetState(): void {
  queue().reset();
  check.mockReset();
  notifyAdmins.mockReset();
  vi.mocked(captureError).mockReset();
  vi.mocked(Sentry.captureMessage).mockReset();
}

describe('checkUncheckedGameCommentTexts', () => {
  beforeEach(resetState);

  it('ends after the one query when no comment is unchecked', async () => {
    const c = addComment('checked');
    c.contentCheckHash = sha256Hex(c.body);
    c.contentCheckVerdict = 'passed';

    expect(await checkUncheckedGameCommentTexts()).toEqual({
      checked: 0,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(queue().selectCalls).toBe(1);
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
      contentCheckHash: sha256Hex('Nice Ruy Lopez'),
      contentCheckVerdict: 'passed',
    });
    const set = queue().updateSets[0]!;
    // The check columns, and `updated_at` set to itself: a moved
    // `updated_at` would label the comment "(edited)".
    expect(Object.keys(set).sort()).toEqual([
      'contentCheckCategories',
      'contentCheckFailedAt',
      'contentCheckHash',
      'contentCheckVerdict',
      'updatedAt',
    ]);
    expect(queue().render(set.contentCheckHash)).toBe(BODY_HASH_SQL);
    expect(queue().render(set.updatedAt)).toBe(UPDATED_AT_UNCHANGED_SQL);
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
    row.contentCheckHash = sha256Hex(row.body);
    row.contentCheckVerdict = 'passed';
    row.body = 'edited body';
    check.mockResolvedValue({ verdict: 'flagged', categories: ['HATE'] });

    expect(await checkUncheckedGameCommentTexts()).toMatchObject({ checked: 1, flagged: 1 });
    expect(check).toHaveBeenCalledWith('edited body');
    expect(row.contentCheckHash).toBe(sha256Hex('edited body'));
  });

  it('marks a comment the check failed on with the failure time only, keeping updated_at, and warns with counts only', async () => {
    const row = addComment('c1');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedGameCommentTexts()).toMatchObject({ checked: 1, failed: 1 });
    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
    const set = queue().updateSets[0]!;
    expect(Object.keys(set).sort()).toEqual(['contentCheckFailedAt', 'updatedAt']);
    expect(queue().render(set.updatedAt)).toBe(UPDATED_AT_UNCHANGED_SQL);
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

    expect(queue().selectJoin).toBe('"games"."id" = "game_comments"."game_id"');
    // A deleted comment, and any comment on a deleted or non-public game, is not judged.
    expect(queue().selectWhere).toContain('"game_comments"."deleted_at" is null');
    expect(queue().selectWhere).toContain('"games"."deleted_at" is null');
    expect(queue().selectWhere).toContain('"games"."status" = $1');
    expect(queue().selectWhere).toContain(
      `"game_comments"."content_check_hash" IS DISTINCT FROM ${BODY_HASH_SQL}`
    );
    expect(queue().selectWhere).toContain(
      '("game_comments"."content_check_failed_at" IS NULL OR "game_comments"."content_check_failed_at" < now() - make_interval(hours => $2))'
    );
    expect(queue().orderBy).toEqual([
      '"game_comments"."created_at" asc',
      '"game_comments"."id" asc',
    ]);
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

    expect(queue().limit).toBe(TEXT_CHECK_BATCH_SIZE);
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
      contentCheckHash: sha256Hex('Try Nf3 here'),
      contentCheckVerdict: 'passed',
    });
    expect(queue().rows[0]!.contentCheckVerdict).toBeNull();
    expect(queue().render(queue().updateSets[0]!.updatedAt)).toBe(UPDATED_AT_UNCHANGED_SQL);
  });

  it("reads the comment through the cron's queue condition, so a deleted, hidden or already judged comment is left alone", async () => {
    addComment('deleted', { deletedAt: new Date() });
    addComment('on-private-game', { game: { status: 'private', deletedAt: null } });
    const judged = addComment('judged');
    judged.contentCheckHash = sha256Hex(judged.body);
    judged.contentCheckVerdict = 'passed';

    for (const id of ['deleted', 'on-private-game', 'judged']) await checkGameCommentTextNow(id);

    expect(check).not.toHaveBeenCalled();
    expect(queue().selectWhere).toContain('"game_comments"."deleted_at" is null');
    expect(queue().selectWhere).toContain('"games"."status" = $1');
    expect(queue().selectWhere).toContain('"game_comments"."content_check_hash" IS DISTINCT FROM');
    expect(queue().selectWhere).toContain('"game_comments"."id" = $3');
  });

  it('records flagged with the same admin notification as the cron', async () => {
    addComment('c1', { body: 'something rude' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });

    await checkGameCommentTextNow('c1');

    expect(queue().rows[0]).toMatchObject({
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
    queue().selectError = new Error('connection reset');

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
