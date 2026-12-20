import * as Sentry from '@sentry/nextjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ rows: [] as { count: number; oldest: Date | null }[] }));

vi.mock('@/lib/db', async () => {
  const { actualDbSchema } = await import('@/lib/db/__test-support__/schema-actual');
  return {
    ...(await actualDbSchema()),
    db: { select: () => ({ from: () => ({ where: async () => state.rows }) }) },
  };
});
vi.mock('@sentry/nextjs');

const { warnOverdueContentReports } = await import('./overdue');

const NOW = new Date('2026-12-20T12:00:00.000Z');

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('warnOverdueContentReports', () => {
  it('raises content-reports-overdue with the count and the oldest age, and nothing that identifies a report', async () => {
    state.rows = [{ count: 2, oldest: new Date('2026-12-19T06:30:00.000Z') }];

    expect(await warnOverdueContentReports(NOW)).toBe(2);
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('content-reports-overdue', {
      level: 'warning',
      extra: { count: 2, oldestHours: 29 },
    });
  });

  it('raises nothing while no report is past 24 hours', async () => {
    state.rows = [{ count: 0, oldest: null }];
    expect(await warnOverdueContentReports(NOW)).toBe(0);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });
});
