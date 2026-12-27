import * as Sentry from '@sentry/nextjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import { TEXT_CHECK_BATCH_SIZE, TextCheckFailure } from '@/lib/content/text-check-queue';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';

import {
  type FakeCheckedRow,
  type createFakeCheckQueue,
  sha256Hex,
} from './__test-support__/fake-check-queue';
import {
  checkChunkEditRequestTextNow,
  checkUncheckedChunkEditRequestTexts,
} from './check-unchecked-chunk-edit-request-texts';

/**
 * The run against an in-memory `chunk_edit_requests` table
 * (`fake-check-queue.ts`), each row carrying the state of its chunk that the
 * population reads. The back-off, stopping and budget rules are
 * `judgeTextQueue`'s and are covered by the post job's tests.
 */

type RequestRow = FakeCheckedRow & {
  proposerId: string | null;
  proposedTitle: string | null;
  proposedDescription: string | null;
  comment: string | null;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn';
  chunk: { status: 'draft' | 'published'; deleted: boolean };
};

const judgedText = (request: RequestRow): string =>
  `${request.proposedTitle ?? ''}\n${request.proposedDescription ?? ''}\n${request.comment ?? ''}`;

const fake = vi.hoisted(() => ({
  queue: undefined as unknown as ReturnType<typeof createFakeCheckQueue<RequestRow>>,
}));
const queue = () => fake.queue;

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@/lib/db', async () => {
  const { createFakeCheckQueue: create } = await import('./__test-support__/fake-check-queue');
  fake.queue = create<RequestRow>({
    idColumnSql: '"chunk_edit_requests"."id"',
    judgedText: (request) => judgedText(request),
    inPopulation: (request) =>
      request.proposerId !== null && !request.chunk.deleted && request.chunk.status === 'draft',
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

function addRequest(id: string, overrides: Partial<RequestRow> = {}): RequestRow {
  const row: RequestRow = {
    id,
    proposerId: `proposer-of-${id}`,
    proposedTitle: `title of ${id}`,
    proposedDescription: null,
    comment: `comment of ${id}`,
    status: 'pending',
    chunk: { status: 'draft', deleted: false },
    contentCheckHash: null,
    contentCheckVerdict: null,
    contentCheckCategories: null,
    contentCheckFailedAt: null,
    ...overrides,
  };
  queue().rows.push(row);
  return row;
}

const REQUEST_TEXT_SQL = `(coalesce("chunk_edit_requests"."proposed_title", '') || E'\\n' || coalesce("chunk_edit_requests"."proposed_description", '') || E'\\n' || coalesce("chunk_edit_requests"."comment", ''))`;
const REQUEST_TEXT_HASH_SQL = `encode(sha256(convert_to(${REQUEST_TEXT_SQL}, 'UTF8')), 'hex')`;

beforeEach(() => {
  queue().reset();
  check.mockReset();
  notifyAdmins.mockReset();
  vi.mocked(captureError).mockReset();
  vi.mocked(Sentry.captureMessage).mockReset();
});

describe('checkUncheckedChunkEditRequestTexts', () => {
  it('ends after the one query when no request is unchecked', async () => {
    const request = addRequest('checked');
    request.contentCheckHash = sha256Hex(judgedText(request));
    request.contentCheckVerdict = 'passed';

    expect(await checkUncheckedChunkEditRequestTexts()).toEqual({
      checked: 0,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(queue().selectCalls).toBe(1);
    expect(check).not.toHaveBeenCalled();
  });

  it('judges the proposed title, proposed description and comment as one text, and records passed against its hash without touching updated_at', async () => {
    const row = addRequest('r1', {
      proposedTitle: 'Greek gift sacrifice',
      proposedDescription: 'Bxh7+ first',
      comment: 'The usual name',
    });
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedChunkEditRequestTexts()).toEqual({
      checked: 1,
      passed: 1,
      flagged: 0,
      failed: 0,
    });
    expect(check).toHaveBeenCalledWith('Greek gift sacrifice\nBxh7+ first\nThe usual name');
    expect(row).toMatchObject({
      contentCheckHash: sha256Hex('Greek gift sacrifice\nBxh7+ first\nThe usual name'),
      contentCheckVerdict: 'passed',
    });
    const set = queue().updateSets[0]!;
    // The check columns, and `updated_at` set to itself so that Drizzle does not refresh it.
    expect(Object.keys(set).sort()).toEqual([
      'contentCheckCategories',
      'contentCheckFailedAt',
      'contentCheckHash',
      'contentCheckVerdict',
      'updatedAt',
    ]);
    expect(queue().render(set.contentCheckHash)).toBe(REQUEST_TEXT_HASH_SQL);
    expect(queue().render(set.updatedAt)).toBe('"chunk_edit_requests"."updated_at"');
    expect(notifyAdmins).not.toHaveBeenCalled();
  });

  it('judges a field that was not proposed as an empty line, keeping the three positions', async () => {
    addRequest('r1', { proposedTitle: null, proposedDescription: 'only this', comment: null });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkUncheckedChunkEditRequestTexts();

    expect(check).toHaveBeenCalledWith('\nonly this\n');
  });

  it('records flagged without changing the request, notifies the admin inbox, and warns in Sentry with counts only', async () => {
    const row = addRequest('r1', { comment: 'something rude' });
    addRequest('r2');
    check
      .mockResolvedValueOnce({ verdict: 'flagged', categories: ['INSULTS'] })
      .mockResolvedValueOnce({ verdict: 'passed' });

    expect(await checkUncheckedChunkEditRequestTexts()).toEqual({
      checked: 2,
      passed: 1,
      flagged: 1,
      failed: 0,
    });
    expect(row).toMatchObject({
      contentCheckVerdict: 'flagged',
      contentCheckCategories: ['INSULTS'],
      status: 'pending',
    });
    expect(notifyAdmins.mock.calls.map((call) => call[1])).toEqual([
      { kind: 'chunk_edit_request_text_flagged' },
    ]);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('chunk-edit-request-text-check-flagged', {
      level: 'warning',
      extra: { flagged: 1, checked: 2 },
    });
    expect(JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls)).not.toMatch(
      /r1|r2|rude|INSULTS|proposer/
    );
  });

  it('does not write the verdict when the text changed while it was being judged', async () => {
    const row = addRequest('r1', { comment: 'before' });
    check.mockImplementation(async () => {
      row.comment = 'after';
      return { verdict: 'passed' };
    });

    expect(await checkUncheckedChunkEditRequestTexts()).toMatchObject({ checked: 1, passed: 0 });
    expect(row.contentCheckHash).toBeNull();
    expect(row.contentCheckVerdict).toBeNull();
  });

  it('marks a request the check failed on with the failure time, leaves updated_at alone, and warns with counts only', async () => {
    const row = addRequest('r1');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedChunkEditRequestTexts()).toMatchObject({ checked: 1, failed: 1 });
    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
    const set = queue().updateSets[0]!;
    expect(Object.keys(set).sort()).toEqual(['contentCheckFailedAt', 'updatedAt']);
    expect(queue().render(set.updatedAt)).toBe('"chunk_edit_requests"."updated_at"');
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      'chunk-edit-request-text-check-cron-failed',
      { level: 'warning', extra: { failed: 1, checked: 1 } }
    );
  });

  it('queues requests of every status on a live draft chunk, with a proposer, oldest first', async () => {
    addRequest('pending');
    addRequest('rejected', { status: 'rejected' });
    addRequest('accepted', { status: 'accepted' });
    addRequest('withdrawn', { status: 'withdrawn' });
    addRequest('on-published', { chunk: { status: 'published', deleted: false } });
    addRequest('on-deleted', { chunk: { status: 'draft', deleted: true } });
    addRequest('proposer-gone', { proposerId: null });
    check.mockResolvedValue({ verdict: 'passed' });

    // A resolved request stays in the list on the draft chunk's page, so it is judged too.
    expect(await checkUncheckedChunkEditRequestTexts()).toMatchObject({ checked: 4 });

    const where = queue().selectWhere;
    expect(where).toContain('"chunk_edit_requests"."proposer_id" is not null');
    expect(where).toContain(
      `exists (select 1 from "chunks" where "chunks"."id" = "chunk_edit_requests"."chunk_id" and "chunks"."deleted_at" is null and "chunks"."status" = 'draft')`
    );
    // The one status left out is a moderator's removal, which no list shows.
    expect(where).toContain('"chunk_edit_requests"."status" <> $1');
    expect(where).toContain(
      `"chunk_edit_requests"."content_check_hash" IS DISTINCT FROM ${REQUEST_TEXT_HASH_SQL}`
    );
    expect(where).toContain(
      '("chunk_edit_requests"."content_check_failed_at" IS NULL OR "chunk_edit_requests"."content_check_failed_at" < now() - make_interval(hours => $2))'
    );
    expect(queue().orderBy).toEqual([
      '"chunk_edit_requests"."created_at" asc',
      '"chunk_edit_requests"."id" asc',
    ]);
  });

  it(`takes at most ${TEXT_CHECK_BATCH_SIZE} requests per run`, async () => {
    for (let i = 0; i < TEXT_CHECK_BATCH_SIZE + 5; i++) addRequest(`r${i}`);
    check.mockResolvedValue({ verdict: 'passed' });

    const report = await checkUncheckedChunkEditRequestTexts();

    expect(queue().limit).toBe(TEXT_CHECK_BATCH_SIZE);
    expect(report.checked).toBe(TEXT_CHECK_BATCH_SIZE);
  });
});

describe('checkChunkEditRequestTextNow', () => {
  it('judges only the request it is given and records the verdict against its hash, as the cron would', async () => {
    const older = addRequest('older');
    const row = addRequest('submitted', {
      proposedTitle: null,
      proposedDescription: null,
      comment: 'Please rename',
    });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkChunkEditRequestTextNow('submitted');

    expect(check.mock.calls).toEqual([['\n\nPlease rename']]);
    expect(row).toMatchObject({
      contentCheckHash: sha256Hex('\n\nPlease rename'),
      contentCheckVerdict: 'passed',
    });
    expect(older.contentCheckVerdict).toBeNull();
    expect(queue().selectWhere).toContain('"chunk_edit_requests"."id" = $3');
  });

  it("reads the request through the cron's queue condition, so one on a published or deleted chunk, without a proposer, or already judged is left alone", async () => {
    addRequest('on-published', { chunk: { status: 'published', deleted: false } });
    addRequest('on-deleted', { chunk: { status: 'draft', deleted: true } });
    addRequest('proposer-gone', { proposerId: null });
    const judged = addRequest('judged');
    judged.contentCheckHash = sha256Hex(judgedText(judged));
    judged.contentCheckVerdict = 'passed';

    for (const id of ['on-published', 'on-deleted', 'proposer-gone', 'judged']) {
      await checkChunkEditRequestTextNow(id);
    }

    expect(check).not.toHaveBeenCalled();
  });

  it('records flagged with the same admin notification as the cron', async () => {
    const row = addRequest('r1', { comment: 'something rude' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });

    await checkChunkEditRequestTextNow('r1');

    expect(row.contentCheckVerdict).toBe('flagged');
    expect(notifyAdmins.mock.calls.map((call) => call[1])).toEqual([
      { kind: 'chunk_edit_request_text_flagged' },
    ]);
  });

  it('marks the request with the failure time when the service fails, leaving it for the cron', async () => {
    const row = addRequest('r1');
    check.mockRejectedValue(new Error('timed out'));

    await expect(checkChunkEditRequestTextNow('r1')).resolves.toBeUndefined();

    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
  });

  it('never throws: a database error is reported and nothing is written', async () => {
    const row = addRequest('r1');
    queue().selectError = new Error('connection reset');

    await expect(checkChunkEditRequestTextNow('r1')).resolves.toBeUndefined();

    expect(captureError).toHaveBeenCalledWith(
      expect.any(TextCheckFailure),
      '[checkChunkEditRequestTextNow] text check failed'
    );
    expect(check).not.toHaveBeenCalled();
    expect(row.contentCheckVerdict).toBeNull();
  });

  it("reports a failed write without the request's text", async () => {
    addRequest('r1', { proposedTitle: 'My secret title', comment: 'My secret reason' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });
    notifyAdmins.mockRejectedValue(
      new Error('Failed query: update ... params: r1,My secret title\n\nMy secret reason')
    );

    await expect(checkChunkEditRequestTextNow('r1')).resolves.toBeUndefined();

    const [reported] = vi.mocked(captureError).mock.calls[0]!;
    expect(reported).toMatchObject({ rowId: 'r1' });
    expect(JSON.stringify(vi.mocked(captureError).mock.calls)).not.toMatch(/My secret/);
    expect((reported as Error).message).not.toMatch(/My secret/);
  });
});
