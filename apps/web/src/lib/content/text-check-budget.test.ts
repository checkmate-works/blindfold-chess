import * as Sentry from '@sentry/nextjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import type { TextCheckUsage } from '@/lib/db/schema';
import { captureError } from '@/lib/sentry/capture-error';

/**
 * The database is a double that answers by statement kind: the reserving
 * UPDATE (the one that sets `units`) returns `state.reserved` when the test
 * says the reservation fits, the SELECT returns the day's row as it stands,
 * and any other UPDATE is a notice being claimed: it is recorded, and it
 * changes a row only while `state.claimable` says the notice's column is
 * still null. What the statements themselves do in PostgreSQL, and that
 * overlapping reservations record a notice once, is covered by
 * `text-check-budget.db.test.ts`.
 */
const state = vi.hoisted(() => ({
  reserved: undefined as TextCheckUsage | undefined,
  current: undefined as TextCheckUsage | undefined,
  inserted: [] as unknown[],
  stamps: [] as Record<string, unknown>[],
  claimable: true,
  transactions: 0,
}));

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@/lib/db', async () => {
  const fakeDb = {
    transaction: <T>(run: (tx: unknown) => Promise<T>): Promise<T> => {
      state.transactions++;
      return run(fakeDb);
    },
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
          return { returning: async () => (state.claimable ? [{ day: DAY }] : []) };
        },
      }),
    }),
    select: () => ({
      from: () => ({ where: async () => (state.current ? [state.current] : []) }),
    }),
  };
  return { ...(await actualDbSchema()), db: fakeDb };
});

vi.mock('@sentry/nextjs');
vi.mock('@/lib/sentry/capture-error');

const {
  TEXT_CHECK_DAILY_BUDGET_UNITS,
  TEXT_CHECK_NOTIFY_AT_UNITS,
  reserveTextCheckUnits,
  textUnitsOf,
} = await import('./text-check-budget');

const DAY = '2026-12-19';
const NOW = new Date('2026-12-19T10:00:00.000Z');

function row(overrides: Partial<TextCheckUsage>): TextCheckUsage {
  return { day: DAY, units: 0, halfNotifiedAt: null, exhaustedNotifiedAt: null, ...overrides };
}

function sentryMessages(): string[] {
  return vi.mocked(Sentry.captureMessage).mock.calls.map(([message]) => message as string);
}

/** The kinds of the notifications written to the admin inbox, in order. */
function notifiedKinds(): unknown[] {
  return notifyAdmins.mock.calls.map((call) => call[1]);
}

beforeEach(() => {
  state.reserved = undefined;
  state.current = undefined;
  state.inserted = [];
  state.stamps = [];
  state.claimable = true;
  state.transactions = 0;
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
    expect(notifiedKinds()).toEqual([]);
  });

  it('uses the UTC date, not the server’s local one', async () => {
    state.reserved = row({ day: '2026-12-18', units: 1 });
    await reserveTextCheckUnits(1, new Date('2026-12-18T23:30:00.000-00:00'));
    expect(state.inserted).toEqual([{ day: '2026-12-18' }]);
  });

  it('records one "half" notice in the admin inbox on the first reservation that reaches half the budget', async () => {
    state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS });
    await expect(reserveTextCheckUnits(1, NOW)).resolves.toBe(true);

    expect(state.stamps).toEqual([{ halfNotifiedAt: NOW }]);
    expect(notifiedKinds()).toEqual([{ kind: 'text_check_budget_half' }]);
    // The claim and the notification are one transaction: a notice whose
    // column was written always has its row in the inbox.
    expect(state.transactions).toBe(1);
    expect(sentryMessages()).toEqual(['text-check-budget-half']);
    expect(vi.mocked(Sentry.captureMessage).mock.calls[0]![1]).toEqual({
      level: 'warning',
      extra: { day: DAY, units: TEXT_CHECK_NOTIFY_AT_UNITS, budget: TEXT_CHECK_DAILY_BUDGET_UNITS },
    });
  });

  it('records no "half" notice below the threshold', async () => {
    state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS - 1 });
    await reserveTextCheckUnits(1, NOW);
    expect(notifiedKinds()).toEqual([]);
    expect(sentryMessages()).toEqual([]);
  });

  it('does not touch the database for the "half" notice once the day’s row says it was recorded', async () => {
    state.reserved = row({ units: 4000, halfNotifiedAt: new Date('2026-12-19T08:00:00Z') });
    await reserveTextCheckUnits(1, NOW);
    expect(state.stamps).toEqual([]);
    expect(notifiedKinds()).toEqual([]);
    expect(sentryMessages()).toEqual([]);
  });

  it('records nothing and warns nobody when another reservation claimed the notice first', async () => {
    // This call read the row before the other one wrote the column.
    state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS });
    state.claimable = false;
    await expect(reserveTextCheckUnits(1, NOW)).resolves.toBe(true);
    expect(notifiedKinds()).toEqual([]);
    expect(sentryMessages()).toEqual([]);
  });

  it('refuses a reservation that would cross the budget and records one "exhausted" notice', async () => {
    state.current = row({ units: TEXT_CHECK_DAILY_BUDGET_UNITS, halfNotifiedAt: NOW });
    await expect(reserveTextCheckUnits(1, NOW)).resolves.toBe(false);

    expect(state.stamps).toEqual([{ exhaustedNotifiedAt: NOW }]);
    expect(notifiedKinds()).toEqual([{ kind: 'text_check_budget_exhausted' }]);
    expect(sentryMessages()).toEqual(['text-check-budget-exhausted']);
  });

  it('records no "exhausted" notice again once the day’s row says it was recorded', async () => {
    state.current = row({ units: TEXT_CHECK_DAILY_BUDGET_UNITS, exhaustedNotifiedAt: NOW });
    await expect(reserveTextCheckUnits(1, NOW)).resolves.toBe(false);
    expect(notifiedKinds()).toEqual([]);
    expect(sentryMessages()).toEqual([]);
  });

  it('does not fail the reservation when the notice cannot be written, and reports it', async () => {
    state.reserved = row({ units: TEXT_CHECK_NOTIFY_AT_UNITS });
    notifyAdmins.mockRejectedValueOnce(new Error('database is down'));
    await expect(reserveTextCheckUnits(1, NOW)).resolves.toBe(true);
    expect(captureError).toHaveBeenCalledTimes(1);
    expect(sentryMessages()).toEqual([]);
  });
});
