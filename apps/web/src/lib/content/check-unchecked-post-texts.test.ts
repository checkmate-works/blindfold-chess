import * as Sentry from '@sentry/nextjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TextCheckBudgetExhaustedError, checkText } from '@/lib/content/text-check';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';

import {
  type FakeCheckedRow,
  type createFakeCheckQueue,
  sha256Hex,
} from './__test-support__/fake-check-queue';
import {
  UNCHECKED_POST_TEXT_BATCH_SIZE,
  UNCHECKED_POST_TEXT_MAX_CONSECUTIVE_FAILURES,
  UNCHECKED_POST_TEXT_RETRY_AFTER_HOURS,
  checkUncheckedPostTexts,
} from './check-unchecked-post-texts';

/**
 * The run against an in-memory `topic_posts` table (`fake-check-queue.ts`).
 * Its fake UPDATE applies only while the row still holds the judged text,
 * which is what lets the edited-while-judged case be observed rather than
 * asserted on the SQL text.
 */

type PostRow = FakeCheckedRow & {
  content: string;
  deletedAt: Date | null;
};

const RETRY_AFTER_MS = UNCHECKED_POST_TEXT_RETRY_AFTER_HOURS * 60 * 60 * 1000;

const fake = vi.hoisted(() => ({
  queue: undefined as unknown as ReturnType<typeof createFakeCheckQueue<PostRow>>,
}));
const queue = () => fake.queue;

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@/lib/db', async () => {
  const { createFakeCheckQueue: create } = await import('./__test-support__/fake-check-queue');
  fake.queue = create<PostRow>({
    idColumnSql: '"topic_posts"."id"',
    judgedText: (post) => post.content,
    inPopulation: (post) => post.deletedAt === null,
  });
  return { ...(await actualDbSchema()), db: fake.queue.db };
});

// Mocked whole: the real check reaches the budget table and the service.
vi.mock('@/lib/content/text-check', () => ({
  checkText: vi.fn(),
  TextCheckBudgetExhaustedError: class TextCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@/lib/sentry/capture-error');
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
  queue().rows.push(row);
  return row;
}

describe('checkUncheckedPostTexts', () => {
  beforeEach(() => {
    queue().reset();
    check.mockReset();
    vi.mocked(captureError).mockReset();
    vi.mocked(Sentry.captureMessage).mockReset();
  });

  it('ends after the one query when no post is unchecked', async () => {
    addPost('checked', {
      content: 'hello',
      contentCheckHash: sha256Hex('hello'),
      contentCheckVerdict: 'passed',
    });

    expect(await checkUncheckedPostTexts()).toEqual({
      checked: 0,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(queue().selectCalls).toBe(1);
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
      contentCheckHash: sha256Hex(row.content),
      contentCheckVerdict: 'passed',
    });
    const set = queue().updateSets[0]!;
    expect(queue().render(set.contentCheckHash)).toBe(
      `encode(sha256(convert_to("topic_posts"."content", 'UTF8')), 'hex')`
    );
    expect(set.updatedAt).not.toBeInstanceOf(Date);
    expect(queue().render(set.updatedAt)).toBe('"topic_posts"."updated_at"');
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
      contentCheckHash: sha256Hex('original text'),
      contentCheckVerdict: 'passed',
    });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['HATE'] });

    await checkUncheckedPostTexts();

    expect(check).toHaveBeenCalledWith('edited text');
    expect(row).toMatchObject({
      contentCheckHash: sha256Hex('edited text'),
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
    const set = queue().updateSets[0]!;
    expect(queue().render(set.contentCheckFailedAt)).toBe('now()');
    expect(queue().render(set.updatedAt)).toBe('"topic_posts"."updated_at"');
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

    expect(queue().updateSets[0]).toMatchObject({ contentCheckFailedAt: null });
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
    expect(
      queue()
        .rows.slice(3)
        .every((p) => p.contentCheckFailedAt === null)
    ).toBe(true);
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

    expect(queue().selectWhere).toContain('"topic_posts"."deleted_at" is null');
    expect(queue().selectWhere).toContain(
      `"topic_posts"."content_check_hash" IS DISTINCT FROM encode(sha256(convert_to("topic_posts"."content", 'UTF8')), 'hex')`
    );
    expect(queue().selectWhere).toContain(
      '("topic_posts"."content_check_failed_at" IS NULL OR "topic_posts"."content_check_failed_at" < now() - make_interval(hours => $1))'
    );
    expect(queue().selectWhere).not.toContain('topic_type');
    expect(queue().orderBy).toEqual(['"topic_posts"."created_at" asc', '"topic_posts"."id" asc']);
  });

  it(`takes at most ${UNCHECKED_POST_TEXT_BATCH_SIZE} rows per run`, async () => {
    for (let i = 0; i < UNCHECKED_POST_TEXT_BATCH_SIZE + 5; i++) addPost(`p${i}`);
    check.mockResolvedValue({ verdict: 'passed' });

    const report = await checkUncheckedPostTexts();

    expect(queue().limit).toBe(UNCHECKED_POST_TEXT_BATCH_SIZE);
    expect(report.checked).toBe(UNCHECKED_POST_TEXT_BATCH_SIZE);
  });
});
