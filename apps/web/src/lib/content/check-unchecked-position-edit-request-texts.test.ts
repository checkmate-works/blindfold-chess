import { beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import { TextCheckFailure } from '@/lib/content/text-check-queue';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';

import type { FakeCheckedRow, createFakeCheckQueue } from './__test-support__/fake-check-queue';
import { checkPositionEditRequestTextNow } from './check-unchecked-position-edit-request-texts';

/**
 * What the check right after a submit does with an error, against an
 * in-memory `position_edit_requests` table (`fake-check-queue.ts`). Which
 * requests are judged and what is recorded is covered by the `.db.test.ts`.
 */

type RequestRow = FakeCheckedRow & { comment: string };

const fake = vi.hoisted(() => ({
  queue: undefined as unknown as ReturnType<typeof createFakeCheckQueue<RequestRow>>,
}));

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@/lib/db', async () => {
  const { createFakeCheckQueue: create } = await import('./__test-support__/fake-check-queue');
  fake.queue = create<RequestRow>({
    idColumnSql: '"position_edit_requests"."id"',
    judgedText: (request) => request.comment,
    inPopulation: () => true,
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

function addRequest(id: string, comment: string): RequestRow {
  const row: RequestRow = {
    id,
    comment,
    contentCheckHash: null,
    contentCheckVerdict: null,
    contentCheckCategories: null,
    contentCheckFailedAt: null,
  };
  fake.queue.rows.push(row);
  return row;
}

beforeEach(() => {
  fake.queue.reset();
  check.mockReset();
  notifyAdmins.mockReset();
  vi.mocked(captureError).mockReset();
});

describe('checkPositionEditRequestTextNow', () => {
  it('never throws: a database error is reported and nothing is written', async () => {
    const row = addRequest('r1', 'Because');
    fake.queue.selectError = new Error('connection reset');

    await expect(checkPositionEditRequestTextNow('r1')).resolves.toBeUndefined();

    expect(captureError).toHaveBeenCalledWith(
      expect.any(TextCheckFailure),
      '[checkPositionEditRequestTextNow] text check failed'
    );
    expect(check).not.toHaveBeenCalled();
    expect(row.contentCheckVerdict).toBeNull();
  });

  it("reports a failed write without the request's text", async () => {
    addRequest('r1', 'My secret reason');
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });
    notifyAdmins.mockRejectedValue(
      new Error('Failed query: update ... params: r1,My secret reason')
    );

    await expect(checkPositionEditRequestTextNow('r1')).resolves.toBeUndefined();

    const [reported] = vi.mocked(captureError).mock.calls[0]!;
    expect(reported).toMatchObject({ rowId: 'r1' });
    expect((reported as Error).message).not.toMatch(/My secret/);
    expect(JSON.stringify(vi.mocked(captureError).mock.calls)).not.toMatch(/My secret/);
  });
});
