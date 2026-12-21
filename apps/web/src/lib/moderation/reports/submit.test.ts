import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

import type { ReportTarget } from './targets';

/** The sequence of steps the submission takes, to assert ordering. */
const order: string[] = [];

/** Rows the duplicate check finds (same content, or an open report). */
let existingRows: { id: string }[] = [];
/** Reports the reporter filed in the trailing 24 hours. */
let recentCount = 0;
/** Rows the insert returns; `[]` simulates a unique-key conflict. */
let insertReturning: { id: string }[] = [{ id: 'new-report' }];
const insertedValues: unknown[] = [];
const executedSql: string[] = [];

function render(query: SQL): string {
  return new PgDialect().sqlToQuery(query).sql.replace(/\s+/g, ' ');
}

/** `select … from content_reports where … [limit]` — the first is the duplicate check, the second the count. */
function selectChain(fields: Record<string, unknown>) {
  const isCount = 'value' in fields;
  const resolve = () => {
    order.push(isCount ? 'count' : 'duplicateCheck');
    return isCount ? [{ value: recentCount }] : existingRows;
  };
  return {
    from: () => ({
      // Lazily thenable, like a Drizzle query: nothing runs until awaited.
      where: () => ({
        then: (onFulfilled: (rows: unknown) => unknown, onRejected?: (e: unknown) => unknown) =>
          Promise.resolve().then(resolve).then(onFulfilled, onRejected),
        limit: () => Promise.resolve().then(resolve),
      }),
    }),
  };
}

const tx = {
  execute: vi.fn(async (query: SQL) => {
    const text = render(query);
    executedSql.push(text);
    if (text.includes('pg_advisory_xact_lock')) order.push('lock');
    return [];
  }),
  select: (fields: Record<string, unknown>) => selectChain(fields),
  insert: () => ({
    values: (values: unknown) => {
      insertedValues.push(values);
      return {
        onConflictDoNothing: () => ({
          returning: async () => {
            order.push('insert');
            return insertReturning;
          },
        }),
      };
    },
  }),
};

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    transaction: async (callback: (t: typeof tx) => Promise<unknown>) => {
      order.push('begin');
      const result = await callback(tx);
      order.push('commit');
      return result;
    },
  },
}));

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/admin-notifications/notify')>()),
  notifyAdmins,
}));

vi.mock('@/lib/security/rate-limit');
vi.mock('./targets', () => ({ loadReportTarget: vi.fn() }));

const { checkRateLimit, RATE_LIMITS } = await import('@/lib/security/rate-limit');
const { loadReportTarget } = await import('./targets');
const { submitContentReport } = await import('./submit');

const REPORTER_ID = '00000000-0000-4000-8000-0000000000bb';
const AUTHOR_ID = '00000000-0000-4000-8000-0000000000aa';
const TARGET_ID = '00000000-0000-4000-8000-000000000001';

const target: ReportTarget = {
  authorId: AUTHOR_ID,
  authorUsername: 'author',
  snapshot: { title: null, body: 'rude words', context: {}, attachments: [] },
  contentHash: 'a'.repeat(64),
};

const validInput = {
  reporterId: REPORTER_ID,
  targetType: 'topic_post',
  targetId: TARGET_ID,
  reason: 'harassment',
  details: '',
};

beforeEach(() => {
  order.length = 0;
  existingRows = [];
  recentCount = 0;
  insertReturning = [{ id: 'new-report' }];
  insertedValues.length = 0;
  executedSql.length = 0;
  vi.mocked(checkRateLimit).mockReset().mockResolvedValue({ success: true });
  vi.mocked(loadReportTarget).mockReset().mockResolvedValue(target);
});

describe('submitContentReport', () => {
  describe('request-rate limit (step 0)', () => {
    it('counts every request, invalid ones included, against the hourly request limit', async () => {
      await submitContentReport({ ...validInput, targetType: 'nope' });

      expect(checkRateLimit).toHaveBeenCalledWith(
        REPORTER_ID,
        RATE_LIMITS.submitContentReportRequest
      );
    });

    it('rejects as rateLimited without reading the target once the request limit is reached', async () => {
      vi.mocked(checkRateLimit).mockResolvedValue({ error: 'rateLimited' });

      expect(await submitContentReport(validInput)).toEqual({ error: 'rateLimited' });
      expect(loadReportTarget).not.toHaveBeenCalled();
    });
  });

  describe('input checks (steps 1–2)', () => {
    it.each([
      ['an unknown target type', { targetType: 'shared_game' }],
      ['a target id that is not a UUID', { targetId: 'abc' }],
      ['a non-string target id', { targetId: 42 }],
      ['an unknown reason', { reason: 'boring' }],
      ['non-string details', { details: { text: 'x' } }],
    ])('rejects %s as invalidInput', async (_label, patch) => {
      expect(await submitContentReport({ ...validInput, ...patch })).toEqual({
        error: 'invalidInput',
      });
      expect(loadReportTarget).not.toHaveBeenCalled();
    });

    it('requires details when the reason is other', async () => {
      expect(
        await submitContentReport({ ...validInput, reason: 'other', details: '  ​ ' })
      ).toEqual({ error: 'detailsRequired' });
    });

    it('rejects details over the limit instead of cutting them', async () => {
      expect(await submitContentReport({ ...validInput, details: 'x'.repeat(1001) })).toEqual({
        error: 'detailsTooLong',
      });
    });

    it('accepts details exactly at the limit and stores them trimmed', async () => {
      const details = 'x'.repeat(1000);
      expect(await submitContentReport({ ...validInput, details: ` ${details} ` })).toEqual({
        success: true,
        alreadyReported: false,
      });
      expect(insertedValues[0]).toMatchObject({ details });
    });

    it('stores empty details as null', async () => {
      await submitContentReport(validInput);
      expect(insertedValues[0]).toMatchObject({ details: null });
    });
  });

  describe('target checks (steps 3–4)', () => {
    it('answers targetNotFound for a target the reporter cannot see, writing nothing', async () => {
      vi.mocked(loadReportTarget).mockResolvedValue(null);

      expect(await submitContentReport(validInput)).toEqual({ error: 'targetNotFound' });
      expect(loadReportTarget).toHaveBeenCalledWith('topic_post', TARGET_ID, REPORTER_ID);
      expect(order).toEqual([]);
    });

    it('does not let a member report their own content', async () => {
      vi.mocked(loadReportTarget).mockResolvedValue({ ...target, authorId: REPORTER_ID });

      expect(await submitContentReport(validInput)).toEqual({ error: 'cannotReportOwnContent' });
      expect(order).toEqual([]);
    });
  });

  describe('the locked transaction (step 5)', () => {
    it('takes the per-reporter lock before counting, inside the same transaction', async () => {
      await submitContentReport(validInput);

      expect(order).toEqual(['begin', 'lock', 'duplicateCheck', 'count', 'insert', 'commit']);
      const lock = executedSql.find((text) => text.includes('pg_advisory_xact_lock'));
      expect(lock).toContain('hashtextextended');
    });

    it('keys the lock on the reporter', async () => {
      await submitContentReport(validInput);

      const call = tx.execute.mock.calls[0]?.[0];
      expect(call).toBeDefined();
      const { params } = new PgDialect().sqlToQuery(call as SQL);
      expect(params).toContain(`content_report:${REPORTER_ID}`);
    });

    it('succeeds without adding a row when the same content was already reported', async () => {
      existingRows = [{ id: 'earlier' }];

      expect(await submitContentReport(validInput)).toEqual({
        success: true,
        alreadyReported: true,
      });
      expect(order).not.toContain('insert');
      expect(order).not.toContain('count');
    });

    it('succeeds without adding a row while the reporter has an open report on the target', async () => {
      // The duplicate check matches on "same hash OR still open"; an open
      // report on edited content is found the same way.
      vi.mocked(loadReportTarget).mockResolvedValue({ ...target, contentHash: 'b'.repeat(64) });
      existingRows = [{ id: 'open-on-old-content' }];

      expect(await submitContentReport(validInput)).toEqual({
        success: true,
        alreadyReported: true,
      });
      expect(insertedValues).toHaveLength(0);
    });

    it('adds a new row when the content changed after the earlier report was resolved', async () => {
      vi.mocked(loadReportTarget).mockResolvedValue({ ...target, contentHash: 'c'.repeat(64) });
      existingRows = [];

      expect(await submitContentReport(validInput)).toEqual({
        success: true,
        alreadyReported: false,
      });
      expect(insertedValues[0]).toEqual({
        reporterId: REPORTER_ID,
        targetType: 'topic_post',
        targetId: TARGET_ID,
        targetAuthorId: AUTHOR_ID,
        reason: 'harassment',
        details: null,
        contentSnapshot: target.snapshot,
        contentHash: 'c'.repeat(64),
      });
    });

    it('rejects once the reporter has filed 20 reports in 24 hours', async () => {
      recentCount = 20;

      expect(await submitContentReport(validInput)).toEqual({ error: 'rateLimited' });
      expect(order).not.toContain('insert');
    });

    it('accepts the 20th report of the day', async () => {
      recentCount = 19;

      expect(await submitContentReport(validInput)).toEqual({
        success: true,
        alreadyReported: false,
      });
    });

    it('treats an insert that hit the unique key as already reported', async () => {
      insertReturning = [];

      expect(await submitContentReport(validInput)).toEqual({
        success: true,
        alreadyReported: true,
      });
    });

    it('stores a report on a target whose author account is gone with no author', async () => {
      vi.mocked(loadReportTarget).mockResolvedValue({
        ...target,
        authorId: null,
        authorUsername: null,
      });

      await submitContentReport(validInput);
      expect(insertedValues[0]).toMatchObject({ targetAuthorId: null });
    });
  });

  describe('the moderators’ notification', () => {
    it('writes one for the target, in the transaction and after the report', async () => {
      notifyAdmins.mockImplementation(async () => {
        order.push('notify');
        return true;
      });
      await submitContentReport({ ...validInput, targetId: TARGET_ID.toUpperCase() });

      expect(notifyAdmins).toHaveBeenCalledTimes(1);
      expect(notifyAdmins).toHaveBeenCalledWith(tx, {
        kind: 'content_report',
        target: { type: 'topic_post', id: TARGET_ID.toUpperCase() },
        // Per target, whatever the id's case, so later reports on it add none.
        dedupeKey: `report:topic_post:${TARGET_ID}`,
      });
      expect(order.slice(-3)).toEqual(['insert', 'notify', 'commit']);
    });

    it('writes none for a duplicate, or for a report the unique key refused', async () => {
      existingRows = [{ id: 'earlier' }];
      await submitContentReport(validInput);
      existingRows = [];
      insertReturning = [];
      await submitContentReport(validInput);
      expect(notifyAdmins).not.toHaveBeenCalled();
    });

    it('fails the report when the notification cannot be written, so neither is stored', async () => {
      notifyAdmins.mockRejectedValueOnce(new Error('database is down'));
      await expect(submitContentReport(validInput)).rejects.toThrow('database is down');
      expect(order).not.toContain('commit');
    });
  });
});
