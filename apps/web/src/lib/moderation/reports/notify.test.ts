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
} = {
  newRows: [],
  staleRows: [],
  overdue: { count: 0, oldest: null },
  selectWheres: [],
  updates: [],
};

vi.mock('@sentry/nextjs');

type StoredBatch = {
  id: string;
  createdAt: Date;
  sentAt: Date | null;
  payload: { from: string; to: string; subject: string; html: string };
  newReportIds: string[];
  reminderReportIds: string[];
};
let pendingBatch: StoredBatch | null = null;
let failCompletion = false;

vi.mock('@/lib/db', async () => {
  const schema = await actualDbSchema();
  const database = {
    execute: vi.fn(async () => []),
    select: () => ({
      from: (table: unknown) => ({
        where: (condition: SQL | undefined) => {
          if (table === schema.reportNotificationBatches)
            return { limit: async () => (pendingBatch ? [pendingBatch] : []) };
          const query = render(condition);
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
          pendingBatch = { ...values, id: 'batch-1', sentAt: null };
          return [pendingBatch];
        },
      }),
    }),
    update: (table: unknown) => ({
      set: (values: Record<string, unknown>) => ({
        where: (condition: SQL | undefined) => {
          if (table === schema.reportNotificationBatches) {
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
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 60 * 60 * 1000);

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

function sentEmail(): { from: string; to: string; subject: string; html: string } {
  return mockSend.mock.calls[0]![0];
}

function sentryMessages(): string[] {
  return vi.mocked(Sentry.captureMessage).mock.calls.map(([message]) => message);
}

beforeEach(() => {
  pendingBatch = null;
  failCompletion = false;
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

    expect(result).toEqual({ sent: true, newCount: 3, staleCount: 0, overdueCount: 0 });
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

    expect(result).toEqual({ sent: true, newCount: 0, staleCount: 2, overdueCount: 0 });
    const email = sentEmail();
    expect(email.subject).toBe('[Blindfold Chess] 2 reports waiting over 12 hours');
    expect(email.html).toContain('2 reports still open after 12 hours; the oldest is 20 hours old');
    expect(state.updates).toHaveLength(1);
    expect(state.updates[0]!.values).toEqual({ remindedAt: NOW });
    expect(render(state.updates[0]!.where)).toContain(`in ('s1', 's2')`);
  });

  it('sends nothing and stamps nothing when there is nothing new or stale', async () => {
    const result = await notifyOpenContentReports(NOW);

    expect(result).toEqual({ sent: false, newCount: 0, staleCount: 0, overdueCount: 0 });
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
});
