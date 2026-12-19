import * as Sentry from '@sentry/nextjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import type { TextCheckUsage } from '@/lib/db/schema';
import { captureError } from '@/lib/sentry/capture-error';

/**
 * The database is a double that answers by statement kind: the reserving
 * UPDATE (the one that sets `units`) returns `state.reserved` when the test
 * says the reservation fits, the SELECT returns the day's row as it stands,
 * and any other UPDATE is a notice being stamped and is recorded. What the
 * reservation statement itself does in PostgreSQL is covered by
 * `text-check-budget.db.test.ts`.
 */
const state = vi.hoisted(() => ({
  reserved: undefined as TextCheckUsage | undefined,
  current: undefined as TextCheckUsage | undefined,
  inserted: [] as unknown[],
  stamps: [] as Record<string, unknown>[],
}));

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    insert: () => ({
      values: (values: unknown) => ({
        onConflictDoNothing: async () => {
          state.inserted.push(values);
        },
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: () => {
          if ('units' in values) {
            return { returning: async () => (state.reserved ? [state.reserved] : []) };
          }
          state.stamps.push(values);
          return Promise.resolve();
        },
      }),
    }),
    select: () => ({
      from: () => ({ where: async () => (state.current ? [state.current] : []) }),
    }),
  },
}));

const mockSend = vi.fn();
vi.mock('resend', () => ({
  Resend: vi.fn(function Resend() {
    return { emails: { send: mockSend } };
  }),
}));

vi.mock('@sentry/nextjs');
vi.mock('@/lib/sentry/capture-error');

const {
  TEXT_CHECK_DAILY_BUDGET_UNITS,
  TEXT_CHECK_NOTICE_RETRY_INTERVAL_MS,
  TEXT_CHECK_NOTIFY_AT_UNITS,
  reserveTextCheckUnits,
  resetTextCheckBudgetNoticeAttemptsForTests,
  textUnitsOf,
} = await import('./text-check-budget');

const NOW = new Date('2026-12-19T10:00:00.000Z');
const DAY = '2026-12-19';

function row(overrides: Partial<TextCheckUsage>): TextCheckUsage {
  return { day: DAY, units: 0, halfNotifiedAt: null, exhaustedNotifiedAt: null, ...overrides };
}

function sentryMessages(): string[] {
  return vi.mocked(Sentry.captureMessage).mock.calls.map(([message]) => message as string);
}

function useMail() {
  vi.stubEnv('MODERATION_NOTIFY_EMAIL', 'moderation@example.com');
  vi.stubEnv('CONTACT_TO_EMAIL', 'contact@example.com');
  vi.stubEnv('CONTACT_FROM_EMAIL', 'noreply@example.com');
  vi.stubEnv('RESEND_API_KEY', 're_test');
}

beforeEach(() => {
  state.reserved = undefined;
  state.current = undefined;
  state.inserted = [];
  state.stamps = [];
  resetTextCheckBudgetNoticeAttemptsForTests();
  mockSend.mockResolvedValue({ data: { id: 'email-1' }, error: null });
  useMail();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('textUnitsOf', () => {
  it.each([
    ['', 1],
    ['a', 1],
    ['a'.repeat(1000), 1],
    ['a'.repeat(1001), 2],
    ['a'.repeat(2000), 2],
  ])('counts %#: a text of that length as %i unit(s)', (text, units) => {
    expect(textUnitsOf(text)).toBe(units);
  });

  it('counts UTF-16 code units, so a text of emoji is never under-counted', () => {
    // 600 emoji are 1,200 UTF-16 code units: two units, not one.
    expect(textUnitsOf('♞'.repeat(600))).toBe(1);
    expect(textUnitsOf('😀'.repeat(600))).toBe(2);
  });
});

describe('reserveTextCheckUnits', () => {
  it('creates the UTC day’s row and reserves when the units fit', async () => {
    state.reserved = row({ units: 10 });
    await expect(reserveTextCheckUnits(2, NOW)).resolves.toBe(true);
    expect(state.inserted).toEqual([{ day: DAY }]);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('uses the UTC date, not the server’s local one', async () => {
    state.reserved = row({ day: '2026-12-18', units: 1 });
    await reserveTextCheckUnits(1, new Date('2026-12-18T23:30:00.000-00:00'));
    expect(state.inserted).toEqual([{ day: '2026-12-18' }]);
  });

  it('sends one "half" notice on the first reservation that reaches half the budget', async () => {
    state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS });
    await expect(reserveTextCheckUnits(1, NOW)).resolves.toBe(true);

    expect(mockSend).toHaveBeenCalledTimes(1);
    const [email, options] = mockSend.mock.calls[0];
    expect(email).toMatchObject({
      from: 'noreply@example.com',
      to: 'moderation@example.com',
      subject: '[Blindfold Chess] Text check at $0.50 today',
    });
    expect(email.html).toContain(DAY);
    expect(email.html).toContain('3,333');
    expect(options).toEqual({ idempotencyKey: `text-check-budget/${DAY}/half` });
    expect(state.stamps).toEqual([{ halfNotifiedAt: NOW }]);
    expect(sentryMessages()).toEqual(['text-check-budget-half']);
  });

  it('does not send the "half" notice below the threshold', async () => {
    state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS - 1 });
    await reserveTextCheckUnits(1, NOW);
    expect(mockSend).not.toHaveBeenCalled();
    expect(sentryMessages()).toEqual([]);
  });

  it('does not send the "half" notice again once it went out', async () => {
    state.reserved = row({ units: 4000, halfNotifiedAt: new Date('2026-12-19T08:00:00Z') });
    await reserveTextCheckUnits(1, NOW);
    expect(mockSend).not.toHaveBeenCalled();
    expect(state.stamps).toEqual([]);
  });

  it('leaves the column unwritten when the send fails, so a later reservation sends again', async () => {
    mockSend.mockResolvedValueOnce({ data: null, error: { message: 'rate limited' } });
    state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS });

    // The failed notice does not fail the reservation.
    await expect(reserveTextCheckUnits(1, NOW)).resolves.toBe(true);
    expect(state.stamps).toEqual([]);
    expect(captureError).toHaveBeenCalledTimes(1);

    state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS + 1 });
    await reserveTextCheckUnits(1, new Date(NOW.getTime() + TEXT_CHECK_NOTICE_RETRY_INTERVAL_MS));
    expect(mockSend).toHaveBeenCalledTimes(2);
    // The retry is the same request, so Resend's idempotency key holds.
    expect(mockSend.mock.calls[1]).toEqual(mockSend.mock.calls[0]);
    expect(state.stamps).toEqual([
      { halfNotifiedAt: new Date(NOW.getTime() + TEXT_CHECK_NOTICE_RETRY_INTERVAL_MS) },
    ]);
  });

  it('does not try a failed notice again in the same process until the retry interval has passed', async () => {
    mockSend.mockResolvedValueOnce({ data: null, error: { message: 'rate limited' } });
    state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS });
    await reserveTextCheckUnits(1, NOW);
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(sentryMessages()).toEqual(['text-check-budget-half']);
    expect(captureError).toHaveBeenCalledTimes(1);

    // The rest of the cron run: every reservation passes the threshold with
    // the column still null, and none of them tries or warns again.
    for (const later of [0, 1, TEXT_CHECK_NOTICE_RETRY_INTERVAL_MS - 1]) {
      state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS + 1 });
      await expect(reserveTextCheckUnits(1, new Date(NOW.getTime() + later))).resolves.toBe(true);
    }
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(sentryMessages()).toEqual(['text-check-budget-half']);
    expect(captureError).toHaveBeenCalledTimes(1);
    expect(state.stamps).toEqual([]);
  });

  it('tries a failed notice again once the retry interval has passed, warning with the attempt', async () => {
    mockSend.mockResolvedValueOnce({ data: null, error: { message: 'rate limited' } });
    mockSend.mockResolvedValueOnce({ data: null, error: { message: 'rate limited' } });
    state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS });
    await reserveTextCheckUnits(1, NOW);
    await reserveTextCheckUnits(1, new Date(NOW.getTime() + TEXT_CHECK_NOTICE_RETRY_INTERVAL_MS));

    expect(mockSend).toHaveBeenCalledTimes(2);
    expect(sentryMessages()).toEqual(['text-check-budget-half', 'text-check-budget-half']);
    expect(captureError).toHaveBeenCalledTimes(2);
    expect(state.stamps).toEqual([]);
  });

  it('spaces out the attempts per kind, so a failed "half" notice does not hold back "exhausted"', async () => {
    mockSend.mockResolvedValueOnce({ data: null, error: { message: 'rate limited' } });
    state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS });
    await reserveTextCheckUnits(1, NOW);

    state.reserved = undefined;
    state.current = row({ units: TEXT_CHECK_DAILY_BUDGET_UNITS });
    await expect(reserveTextCheckUnits(1, NOW)).resolves.toBe(false);
    expect(mockSend).toHaveBeenCalledTimes(2);
    expect(state.stamps).toEqual([{ exhaustedNotifiedAt: NOW }]);
  });

  it('does not fail the reservation when the send throws', async () => {
    mockSend.mockRejectedValueOnce(new Error('network down'));
    state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS });
    await expect(reserveTextCheckUnits(1, NOW)).resolves.toBe(true);
    expect(captureError).toHaveBeenCalledTimes(1);
  });

  it('refuses a reservation that would cross the budget and sends one "exhausted" notice', async () => {
    state.current = row({ units: TEXT_CHECK_DAILY_BUDGET_UNITS - 1, halfNotifiedAt: NOW });
    await expect(reserveTextCheckUnits(2, NOW)).resolves.toBe(false);

    expect(mockSend).toHaveBeenCalledTimes(1);
    const [email, options] = mockSend.mock.calls[0];
    expect(email.subject).toBe('[Blindfold Chess] Text check stopped: daily budget reached');
    expect(email.html).toContain('6,666');
    expect(options).toEqual({ idempotencyKey: `text-check-budget/${DAY}/exhausted` });
    expect(state.stamps).toEqual([{ exhaustedNotifiedAt: NOW }]);
    expect(sentryMessages()).toEqual(['text-check-budget-exhausted']);
  });

  it('does not send the "exhausted" notice again once it went out', async () => {
    state.current = row({ units: TEXT_CHECK_DAILY_BUDGET_UNITS, exhaustedNotifiedAt: NOW });
    await expect(reserveTextCheckUnits(1, NOW)).resolves.toBe(false);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('falls back to CONTACT_TO_EMAIL when MODERATION_NOTIFY_EMAIL is unset', async () => {
    vi.stubEnv('MODERATION_NOTIFY_EMAIL', '');
    state.current = row({ units: TEXT_CHECK_DAILY_BUDGET_UNITS });
    await reserveTextCheckUnits(1, NOW);
    expect(mockSend.mock.calls[0][0].to).toBe('contact@example.com');
  });

  it('sends nothing, warns with the variable names and marks the day’s notice handled when the mail settings are missing', async () => {
    vi.stubEnv('MODERATION_NOTIFY_EMAIL', '');
    vi.stubEnv('CONTACT_TO_EMAIL', '');
    vi.stubEnv('RESEND_API_KEY', '');
    state.current = row({ units: TEXT_CHECK_DAILY_BUDGET_UNITS });

    await expect(reserveTextCheckUnits(1, NOW)).resolves.toBe(false);

    expect(mockSend).not.toHaveBeenCalled();
    // Written although nothing was sent: retrying cannot help until the
    // settings are deployed, so the day's notice of this kind is done.
    expect(state.stamps).toEqual([{ exhaustedNotifiedAt: NOW }]);
    expect(sentryMessages()).toEqual([
      'text-check-budget-exhausted',
      'text-check-budget-notify-unconfigured',
    ]);
    const extra = vi.mocked(Sentry.captureMessage).mock.calls[1][1] as { extra: unknown };
    expect(extra.extra).toEqual({
      missing: ['MODERATION_NOTIFY_EMAIL / CONTACT_TO_EMAIL', 'RESEND_API_KEY'],
    });
  });

  it('does nothing on the next reservation once missing settings marked the notice handled', async () => {
    vi.stubEnv('CONTACT_FROM_EMAIL', '');
    state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS });
    await reserveTextCheckUnits(1, NOW);
    expect(state.stamps).toEqual([{ halfNotifiedAt: NOW }]);
    expect(sentryMessages()).toEqual([
      'text-check-budget-half',
      'text-check-budget-notify-unconfigured',
    ]);

    // The row as the next reservation returns it, with the time written.
    state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS + 1, halfNotifiedAt: NOW });
    await reserveTextCheckUnits(1, new Date(NOW.getTime() + 1));
    expect(state.stamps).toHaveLength(1);
    expect(sentryMessages()).toHaveLength(2);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('puts no post text or member detail in the notice, only the day and counts', async () => {
    state.current = row({ units: TEXT_CHECK_DAILY_BUDGET_UNITS });
    await reserveTextCheckUnits(1, NOW);
    const sent = JSON.stringify(mockSend.mock.calls[0]);
    expect(Object.keys(mockSend.mock.calls[0][0]).sort()).toEqual([
      'from',
      'html',
      'subject',
      'to',
    ]);
    expect(sent).not.toMatch(/user|post id|@(?!example\.com)/i);
  });
});
