import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getDashboardOverview } from './dashboard-overview';

const { rowsByTable, listAllAuthUsers } = vi.hoisted(() => ({
  rowsByTable: new Map<unknown, unknown[]>(),
  listAllAuthUsers: vi.fn(),
}));

// Every query resolves to the rows registered for the table it reads.
vi.mock('@/lib/db', async () => {
  const from = (table: unknown) => {
    const query = Object.assign(Promise.resolve(rowsByTable.get(table) ?? []), {
      innerJoin: () => query,
      where: () => query,
      groupBy: () => query,
      orderBy: () => query,
    });
    return query;
  };
  return {
    ...(await vi.importActual('@/lib/db/schema')),
    db: { select: () => ({ from }), selectDistinct: () => ({ from }) },
  };
});
vi.mock('@/lib/supabase/list-all-auth-users', () => ({ listAllAuthUsers }));

const period = { startDate: '2026-12-04', endDate: '2026-12-06' };
const previous = { startDate: '2026-12-01', endDate: '2026-12-03' };

const account = (id: string, date: string, confirmed = true) => ({
  id,
  created_at: `${date}T12:00:00Z`,
  email_confirmed_at: confirmed ? `${date}T12:05:00Z` : undefined,
  app_metadata: { provider: 'email' },
});

describe('getDashboardOverview signup breakdowns', () => {
  beforeEach(async () => {
    const { profiles, signupPlatforms } = await import('@/lib/db');
    rowsByTable.clear();
    rowsByTable.set(profiles, [{ id: 'web' }, { id: 'unrecorded' }, { id: 'before' }]);
    rowsByTable.set(signupPlatforms, [
      { userId: 'web', platform: 'web' },
      { userId: 'before', platform: 'ios' },
    ]);
    listAllAuthUsers.mockResolvedValue([
      account('web', '2026-12-04'),
      account('unrecorded', '2026-12-05'),
      account('no-username', '2026-12-05'),
      account('unconfirmed', '2026-12-06', false),
      account('before', '2026-12-02'),
      account('unconfirmed-before', '2026-12-02', false),
      account('too-old', '2026-11-01'),
    ]);
  });

  it('puts every new user in one step of the registration', async () => {
    const { breakdowns, metrics } = await getDashboardOverview(period, previous);
    expect(breakdowns.signupProgress).toEqual([
      { bucket: 'completed', total: 2, previousTotal: 1 },
      { bucket: 'noUsername', total: 1, previousTotal: 0 },
      { bucket: 'emailUnconfirmed', total: 1, previousTotal: 1 },
    ]);
    expect(metrics.newUsers).toMatchObject({ total: 4, previousTotal: 2 });
  });

  it('leaves incomplete registrations out of the platform breakdown', async () => {
    const { breakdowns } = await getDashboardOverview(period, previous);
    expect(breakdowns.signupPlatform).toEqual([
      { bucket: 'web', total: 1, previousTotal: 0 },
      { bucket: 'ios', total: 0, previousTotal: 1 },
      { bucket: 'android', total: 0, previousTotal: 0 },
      { bucket: 'none', total: 1, previousTotal: 0 },
    ]);
  });
});
