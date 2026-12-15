import * as Sentry from '@sentry/nextjs';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

/**
 * The digest's value is in what it reads, what it sends and what it stamps,
 * none of which the return value shows. So each SELECT's WHERE is captured
 * and rendered to SQL, the Resend payload is captured, and every UPDATE is
 * recorded with its values and WHERE.
 *
 * Blocks are the exception: the double keeps the times at which blocks were
 * made and answers the count by applying the bounds it reads out of the
 * WHERE, and it keeps completed batches so the next run finds the boundary
 * the previous one stored. A test can then say "this block was made then"
 * and observe in which digest it is counted, across runs.
 */
const dialect = new PgDialect();
function render(condition: SQL | undefined): string {
  if (!condition) return '';
  const { sql, params } = dialect.sqlToQuery(condition);
  const bound = sql.replace(/\$(\d+)/g, (_, i) => {
    const v = params[Number(i) - 1];
    return typeof v === 'string' ? `'${v}'` : String(v);
  });
  return bound.replace(/\s+/g, ' ');
}

type NewRow = { id: string; targetType: string; targetId: string };
type StaleRow = { id: string; createdAt: Date };
type OverdueRow = { count: number; oldest: Date | null };

const state: {
  newRows: NewRow[];
  staleRows: StaleRow[];
  overdue: OverdueRow;
  selectWheres: (SQL | undefined)[];
  updates: { values: Record<string, unknown>; where: SQL | undefined }[];
  /** `created_at` of each row in `user_blocks`. */
  blockTimes: Date[];
  /** Each block count as asked: the window's exclusive start and inclusive end. */
  blockWindows: { after: Date; until: Date }[];
} = {
  newRows: [],
  staleRows: [],
  overdue: { count: 0, oldest: null },
  selectWheres: [],
  updates: [],
  blockTimes: [],
  blockWindows: [],
};

vi.mock('@sentry/nextjs');

type StoredBatch = {
  id: string;
  createdAt: Date;
  sentAt: Date | null;
  payload: {
    from: string;
    to: string;
    subject: string;
    html: string;
    blocks?: { count: number; countedUntil: string };
  };
  newReportIds: string[];
  reminderReportIds: string[];
};
let pendingBatch: StoredBatch | null = null;
let completedBatches: StoredBatch[] = [];
let failCompletion = false;

/** Counts `state.blockTimes` inside the window a rendered `user_blocks` WHERE asks for. */
function countBlocksIn(query: string): number {
  const after = /"user_blocks"\."created_at" > '([^']+)'/.exec(query)?.[1];
  const until = /"user_blocks"\."created_at" <= '([^']+)'/.exec(query)?.[1];
  if (!after || !until) throw new Error(`Unexpected block count query: ${query}`);
  const window = { after: new Date(after), until: new Date(until) };
  state.blockWindows.push(window);
  return state.blockTimes.filter((t) => t > window.after && t <= window.until).length;
}

vi.mock('@/lib/db', async () => {
  const schema = await actualDbSchema();
  const database = {
    execute: vi.fn(async () => []),
    select: () => ({
      from: (table: unknown) => ({
        where: (condition: SQL | undefined) => {
          const query = render(condition);
          if (table === schema.reportNotificationBatches) {
            if (query.includes('"sent_at" is null'))
              return { limit: async () => (pendingBatch ? [pendingBatch] : []) };
            // The latest block boundary any batch stored.
            const boundaries = completedBatches.flatMap(
              (b) => b.payload.blocks?.countedUntil ?? []
            );
            return Promise.resolve([{ countedUntil: boundaries.sort().at(-1) ?? null }]);
          }
          if (table === schema.userBlocks)
            return Promise.resolve([{ count: countBlocksIn(query) }]);
          if (query.includes(' in ('))
            return Promise.resolve(query.includes('notified_at') ? state.newRows : state.staleRows);
          state.selectWheres.push(condition);
          const call = (state.selectWheres.length - 1) % 3;
          if (call === 0) return Promise.resolve(state.newRows);
          if (call === 1) return Promise.resolve(state.staleRows);
          return Promise.resolve([state.overdue]);
        },
      }),
    }),
    insert: () => ({
      values: (values: Omit<StoredBatch, 'id' | 'sentAt'>) => ({
        returning: async () => {
          pendingBatch = { ...values, id: `batch-${completedBatches.length + 1}`, sentAt: null };
          return [pendingBatch];
        },
      }),
    }),
    update: (table: unknown) => ({
      set: (values: Record<string, unknown>) => ({
        where: (condition: SQL | undefined) => {
          if (table === schema.reportNotificationBatches) {
            if (pendingBatch) completedBatches.push({ ...pendingBatch, sentAt: new Date() });
            pendingBatch = null;
            return Promise.resolve();
          }
          if (failCompletion) throw new Error('completion failed');
          state.updates.push({ values, where: condition });
          return Promise.resolve();
        },
      }),
    }),
  };
  return {
    ...schema,
    db: {
      ...database,
      transaction: async (work: (tx: typeof database) => Promise<unknown>) => work(database),
    },
  };
});

const mockSend = vi.fn();
vi.mock('resend', () => ({
  Resend: vi.fn(function Resend() {
    return { emails: { send: mockSend } };
  }),
}));

const { notifyOpenContentReports } = await import('./notify');

const NOW = new Date('2026-12-06T10:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * HOUR);
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * MINUTE);
const NEXT_HOUR = new Date(NOW.getTime() + HOUR);

const ENV_KEYS = [
  'MODERATION_NOTIFY_EMAIL',
  'CONTACT_TO_EMAIL',
  'CONTACT_FROM_EMAIL',
  'RESEND_API_KEY',
] as const;
const originalEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

function configureEmail() {
  process.env.MODERATION_NOTIFY_EMAIL = 'moderators@example.com';
  process.env.CONTACT_TO_EMAIL = 'contact@example.com';
  process.env.CONTACT_FROM_EMAIL = 'noreply@example.com';
  process.env.RESEND_API_KEY = 're_test';
}

function sentEmail(call = 0): { from: string; to: string; subject: string; html: string } {
  return mockSend.mock.calls[call]![0];
}

function sentryMessages(): string[] {
  return vi.mocked(Sentry.captureMessage).mock.calls.map(([message]) => message);
}

beforeEach(() => {
  pendingBatch = null;
  completedBatches = [];
  failCompletion = false;
  state.blockTimes = [];
  state.blockWindows = [];
  state.newRows = [];
  state.staleRows = [];
  state.overdue = { count: 0, oldest: null };
  state.selectWheres = [];
  state.updates = [];
  mockSend.mockReset();
  mockSend.mockResolvedValue({ data: { id: 'email-1' }, error: null });
  vi.mocked(Sentry.captureMessage).mockClear();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  configureEmail();
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
  vi.restoreAllMocks();
});

describe('notifyOpenContentReports', () => {
  it('reuses the persisted payload and delivery key after a completion failure', async () => {
    state.newRows = [{ id: 'r1', targetType: 'topic_post', targetId: 't1' }];
    failCompletion = true;
    await expect(notifyOpenContentReports(NOW)).rejects.toThrow('completion failed');
    const first = mockSend.mock.calls[0];
    failCompletion = false;
    await notifyOpenContentReports(new Date(NOW.getTime() + 60 * 60 * 1000));
    expect(mockSend.mock.calls[1]).toEqual(first);
    expect(first[1]).toEqual({ idempotencyKey: 'content-reports/batch-1' });
  });

  it('stops automatic retries before the delivery key expires', async () => {
    state.newRows = [{ id: 'r1', targetType: 'topic_post', targetId: 't1' }];
    failCompletion = true;
    await expect(notifyOpenContentReports(NOW)).rejects.toThrow('completion failed');
    mockSend.mockClear();
    await expect(
      notifyOpenContentReports(new Date(NOW.getTime() + 23 * 60 * 60 * 1000))
    ).rejects.toThrow('operator reconciliation');
    expect(mockSend).not.toHaveBeenCalled();
    expect(sentryMessages()).toContain('content-reports-delivery-needs-review');
  });

  it('reads open unnotified reports, open unreminded reports older than 12 hours, and open reports older than 24 hours', async () => {
    await notifyOpenContentReports(NOW);

    const [newWhere, staleWhere, overdueWhere] = state.selectWheres.map(render);
    expect(newWhere).toContain(`"content_reports"."status" = 'open'`);
    expect(newWhere).toContain(`"content_reports"."notified_at" is null`);
    expect(staleWhere).toContain(`"content_reports"."status" = 'open'`);
    expect(staleWhere).toContain(
      `"content_reports"."created_at" < '${hoursAgo(12).toISOString()}'`
    );
    expect(staleWhere).toContain(`"content_reports"."reminded_at" is null`);
    expect(overdueWhere).toContain(`"content_reports"."status" = 'open'`);
    expect(overdueWhere).toContain(
      `"content_reports"."created_at" < '${hoursAgo(24).toISOString()}'`
    );
  });

  it('sends one digest for new reports only and stamps them notified, not reminded', async () => {
    state.newRows = [
      { id: 'r1', targetType: 'topic_post', targetId: 't1' },
      { id: 'r2', targetType: 'topic_post', targetId: 't1' },
      { id: 'r3', targetType: 'user', targetId: 'u1' },
    ];

    const result = await notifyOpenContentReports(NOW);

    expect(result).toEqual({
      sent: true,
      newCount: 3,
      staleCount: 0,
      overdueCount: 0,
      newBlockCount: 0,
    });
    expect(mockSend).toHaveBeenCalledTimes(1);
    const email = sentEmail();
    expect(email.to).toBe('moderators@example.com');
    expect(email.from).toBe('noreply@example.com');
    expect(email.subject).toBe('[Blindfold Chess] 3 new content reports');
    expect(email.html).toContain('3 new reports on 2 targets');
    expect(email.html).toContain('<li>topic_post: 2</li>');
    expect(email.html).toContain('<li>user: 1</li>');
    expect(email.html).toContain('/admin/reports');

    expect(state.updates).toHaveLength(1);
    expect(state.updates[0]!.values).toEqual({ notifiedAt: NOW });
    expect(render(state.updates[0]!.where)).toContain(`in ('r1', 'r2', 'r3')`);
  });

  it('never puts report ids, target ids or anything a member wrote in the email', async () => {
    state.newRows = [
      { id: 'report-id-secret', targetType: 'game_comment', targetId: 'target-id-secret' },
    ];
    state.staleRows = [{ id: 'stale-id-secret', createdAt: hoursAgo(13) }];

    await notifyOpenContentReports(NOW);

    const { subject, html } = sentEmail();
    for (const text of [subject, html]) {
      expect(text).not.toContain('secret');
    }
  });

  it('sends a reminder for stale reports only, with the oldest age, and stamps them reminded', async () => {
    state.staleRows = [
      { id: 's1', createdAt: hoursAgo(13) },
      { id: 's2', createdAt: hoursAgo(20) },
    ];

    const result = await notifyOpenContentReports(NOW);

    expect(result).toEqual({
      sent: true,
      newCount: 0,
      staleCount: 2,
      overdueCount: 0,
      newBlockCount: 0,
    });
    const email = sentEmail();
    expect(email.subject).toBe('[Blindfold Chess] 2 reports waiting over 12 hours');
    expect(email.html).toContain('2 reports still open after 12 hours; the oldest is 20 hours old');
    expect(state.updates).toHaveLength(1);
    expect(state.updates[0]!.values).toEqual({ remindedAt: NOW });
    expect(render(state.updates[0]!.where)).toContain(`in ('s1', 's2')`);
  });

  it('sends nothing and stamps nothing when there are no new or stale reports and no new blocks', async () => {
    const result = await notifyOpenContentReports(NOW);

    expect(result).toEqual({
      sent: false,
      newCount: 0,
      staleCount: 0,
      overdueCount: 0,
      newBlockCount: 0,
    });
    expect(mockSend).not.toHaveBeenCalled();
    expect(state.updates).toEqual([]);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('falls back to CONTACT_TO_EMAIL when MODERATION_NOTIFY_EMAIL is unset', async () => {
    delete process.env.MODERATION_NOTIFY_EMAIL;
    state.newRows = [{ id: 'r1', targetType: 'chunk', targetId: 'c1' }];

    await notifyOpenContentReports(NOW);

    expect(sentEmail().to).toBe('contact@example.com');
  });

  it.each(['CONTACT_FROM_EMAIL', 'RESEND_API_KEY'] as const)(
    'warns in Sentry and stamps nothing when %s is unset',
    async (key) => {
      delete process.env[key];
      state.newRows = [{ id: 'r1', targetType: 'position', targetId: 'p1' }];

      const result = await notifyOpenContentReports(NOW);

      expect(result.sent).toBe(false);
      expect(mockSend).not.toHaveBeenCalled();
      expect(state.updates).toEqual([]);
      expect(sentryMessages()).toContain('content-reports-notify-unconfigured');
    }
  );

  it('warns in Sentry and stamps nothing when no recipient is configured', async () => {
    delete process.env.MODERATION_NOTIFY_EMAIL;
    delete process.env.CONTACT_TO_EMAIL;
    state.staleRows = [{ id: 's1', createdAt: hoursAgo(13) }];

    const result = await notifyOpenContentReports(NOW);

    expect(result.sent).toBe(false);
    expect(mockSend).not.toHaveBeenCalled();
    expect(state.updates).toEqual([]);
    expect(sentryMessages()).toContain('content-reports-notify-unconfigured');
  });

  it('throws and stamps nothing when Resend rejects the send, so the next run retries the same reports', async () => {
    state.newRows = [{ id: 'r1', targetType: 'topic_post', targetId: 't1' }];
    state.staleRows = [{ id: 's1', createdAt: hoursAgo(13) }];
    mockSend.mockResolvedValueOnce({ data: null, error: { message: 'rate limited' } });

    await expect(notifyOpenContentReports(NOW)).rejects.toThrow('rate limited');
    expect(state.updates).toEqual([]);
  });

  it('throws and stamps nothing when the Resend call itself throws', async () => {
    state.newRows = [{ id: 'r1', targetType: 'topic_post', targetId: 't1' }];
    mockSend.mockRejectedValueOnce(new Error('network down'));

    await expect(notifyOpenContentReports(NOW)).rejects.toThrow('network down');
    expect(state.updates).toEqual([]);
  });

  it('raises a Sentry warning with only the count and oldest age when an open report is older than 24 hours', async () => {
    state.overdue = { count: 2, oldest: hoursAgo(30) };

    const result = await notifyOpenContentReports(NOW);

    expect(result.overdueCount).toBe(2);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('content-reports-overdue', {
      level: 'warning',
      extra: { count: 2, oldestHours: 30 },
    });
    // Overdue alone is not a reason to email: those reports were already
    // counted in an earlier digest and reminded about.
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('raises the overdue warning even when the email is not configured', async () => {
    delete process.env.RESEND_API_KEY;
    state.overdue = { count: 1, oldest: hoursAgo(25) };
    state.staleRows = [{ id: 's1', createdAt: hoursAgo(25) }];

    await notifyOpenContentReports(NOW);

    expect(sentryMessages()).toEqual([
      'content-reports-overdue',
      'content-reports-notify-unconfigured',
    ]);
  });

  describe('new blocks between members', () => {
    it('sends a digest for new blocks alone, with their number and a link to the blocks in the activity log', async () => {
      state.blockTimes = [minutesAgo(30), minutesAgo(10)];

      const result = await notifyOpenContentReports(NOW);

      expect(result).toEqual({
        sent: true,
        newCount: 0,
        staleCount: 0,
        overdueCount: 0,
        newBlockCount: 2,
      });
      expect(mockSend).toHaveBeenCalledTimes(1);
      const email = sentEmail();
      expect(email.subject).toBe('[Blindfold Chess] 2 new blocks');
      expect(email.html).toContain('2 new blocks between members since the last digest');
      expect(email.html).toContain('/admin/activity-log?action=block');
      // Nothing about reports: there is no report to review and no queue to open.
      expect(email.html).not.toContain('/admin/reports');
      expect(email.html).not.toContain('within 24 hours');
      expect(state.updates).toEqual([]);
    });

    it('writes a single block in the singular', async () => {
      state.blockTimes = [minutesAgo(5)];

      await notifyOpenContentReports(NOW);

      expect(sentEmail().subject).toBe('[Blindfold Chess] 1 new block');
      expect(sentEmail().html).toContain('1 new block between members');
    });

    it('adds the blocks to a digest of new reports, whose subject stays about the reports', async () => {
      state.newRows = [{ id: 'r1', targetType: 'user', targetId: 'u1' }];
      state.blockTimes = [minutesAgo(20), minutesAgo(15), minutesAgo(2)];

      const result = await notifyOpenContentReports(NOW);

      expect(result).toMatchObject({ sent: true, newCount: 1, newBlockCount: 3 });
      expect(mockSend).toHaveBeenCalledTimes(1);
      const email = sentEmail();
      expect(email.subject).toBe('[Blindfold Chess] 1 new content report');
      expect(email.html).toContain('1 new report on 1 target');
      expect(email.html).toContain('/admin/reports');
      expect(email.html).toContain('3 new blocks between members');
      expect(email.html).toContain('/admin/activity-log?action=block');
      expect(state.updates).toHaveLength(1);
      expect(state.updates[0]!.values).toEqual({ notifiedAt: NOW });
    });

    it('keeps the reminder subject when blocks arrive with reports waiting over 12 hours', async () => {
      state.staleRows = [{ id: 's1', createdAt: hoursAgo(13) }];
      state.blockTimes = [minutesAgo(20)];

      await notifyOpenContentReports(NOW);

      const email = sentEmail();
      expect(email.subject).toBe('[Blindfold Chess] 1 report waiting over 12 hours');
      expect(email.html).toContain('1 new block between members');
    });

    it('hands Resend only the email fields, not the block bookkeeping stored with the batch', async () => {
      state.blockTimes = [minutesAgo(5)];

      await notifyOpenContentReports(NOW);

      expect(Object.keys(sentEmail()).sort()).toEqual(['from', 'html', 'subject', 'to']);
    });

    it('counts each block in exactly one digest across successive runs', async () => {
      state.blockTimes = [minutesAgo(30), minutesAgo(10)];
      const first = await notifyOpenContentReports(NOW);

      // One more block before the next run; the two already announced still stand.
      state.blockTimes.push(new Date(NOW.getTime() + 20 * MINUTE));
      const second = await notifyOpenContentReports(NEXT_HOUR);

      expect(first.newBlockCount).toBe(2);
      expect(second.newBlockCount).toBe(1);
      expect(sentEmail(1).subject).toBe('[Blindfold Chess] 1 new block');
      // The second window starts exactly where the first one ended.
      expect(state.blockWindows[1]!.after).toEqual(state.blockWindows[0]!.until);
    });

    it('sends nothing on the run after a digest when no block has been made since', async () => {
      state.blockTimes = [minutesAgo(30)];
      await notifyOpenContentReports(NOW);
      mockSend.mockClear();

      const result = await notifyOpenContentReports(NEXT_HOUR);

      expect(result).toMatchObject({ sent: false, newBlockCount: 0 });
      expect(mockSend).not.toHaveBeenCalled();
    });

    it('leaves a block made in the last minute for the next digest instead of losing it', async () => {
      // Its transaction may not have committed when the first run counts, so
      // the first window ends before it and the second window picks it up.
      state.blockTimes = [minutesAgo(30), new Date(NOW.getTime() - 20 * 1000)];

      const first = await notifyOpenContentReports(NOW);
      const second = await notifyOpenContentReports(NEXT_HOUR);

      expect(state.blockWindows[0]!.until).toEqual(minutesAgo(1));
      expect(first.newBlockCount).toBe(1);
      expect(second.newBlockCount).toBe(1);
    });

    it('counts a block made during quiet hours once a later run has something to send', async () => {
      // Runs that send nothing store no boundary, so the window must keep
      // reaching back to the last one that was stored.
      state.blockTimes = [minutesAgo(30)];
      await notifyOpenContentReports(NOW);
      await notifyOpenContentReports(NEXT_HOUR);
      state.blockTimes.push(new Date(NOW.getTime() + 2 * HOUR - 30 * 1000));
      await notifyOpenContentReports(new Date(NOW.getTime() + 2 * HOUR));

      const fourth = await notifyOpenContentReports(new Date(NOW.getTime() + 3 * HOUR));

      expect(fourth).toMatchObject({ sent: true, newBlockCount: 1 });
      expect(mockSend).toHaveBeenCalledTimes(2);
    });

    it('starts the first window a day back rather than announcing every block ever made', async () => {
      state.blockTimes = [hoursAgo(24 * 30), hoursAgo(25), hoursAgo(23), minutesAgo(10)];

      const result = await notifyOpenContentReports(NOW);

      expect(result.newBlockCount).toBe(2);
      expect(state.blockWindows[0]).toEqual({
        after: new Date(minutesAgo(1).getTime() - 24 * HOUR),
        until: minutesAgo(1),
      });
    });

    it('resends a pending digest as stored, without recounting blocks made since', async () => {
      state.blockTimes = [minutesAgo(30)];
      mockSend.mockResolvedValueOnce({ data: null, error: { message: 'rate limited' } });
      await expect(notifyOpenContentReports(NOW)).rejects.toThrow('rate limited');
      const firstAttempt = mockSend.mock.calls[0];

      state.blockTimes.push(new Date(NOW.getTime() + 20 * MINUTE));
      state.newRows = [{ id: 'r1', targetType: 'user', targetId: 'u1' }];
      const retry = await notifyOpenContentReports(NEXT_HOUR);

      expect(mockSend.mock.calls[1]).toEqual(firstAttempt);
      expect(retry).toMatchObject({ sent: true, newBlockCount: 1 });
      // Only the first attempt counted; the retry asked for no new window.
      expect(state.blockWindows).toHaveLength(1);
      // The report waits for the next batch, and so does the later block.
      expect(state.updates).toEqual([]);

      const next = await notifyOpenContentReports(new Date(NOW.getTime() + 2 * HOUR));
      expect(next).toMatchObject({ sent: true, newCount: 1, newBlockCount: 1 });
    });

    it('does not count blocks when the email is not configured, so they wait for a run that can send', async () => {
      delete process.env.RESEND_API_KEY;
      state.blockTimes = [minutesAgo(30)];

      const unconfigured = await notifyOpenContentReports(NOW);
      configureEmail();
      const configured = await notifyOpenContentReports(NEXT_HOUR);

      expect(unconfigured).toMatchObject({ sent: false, newBlockCount: 0 });
      expect(configured).toMatchObject({ sent: true, newBlockCount: 1 });
    });
  });
});
