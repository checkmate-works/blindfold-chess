import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { profiles } from '@/lib/db/schema';

import { ACCOUNT_PURGE_RETENTION_MS, purgeDeletedAccounts } from './purge-deleted-accounts';

const mockDeleteUser = vi.fn();
const mockCleanUpDeletedAccount = vi.fn();
const mockRetireOwnedLeftovers = vi.fn();

// Rows of the recovery sweep's raw `db.execute` query: profiles whose auth
// user is soft-deleted but whose own `deleted_at` is still NULL.
let mockIncomplete: { id: string; deleted_at: Date | string }[] = [];
const mockExecute = vi.fn((..._args: unknown[]) => Promise.resolve(mockIncomplete));
const order: string[] = [];

// Configurable result of the eligible-accounts query.
let mockTargets: { id: string }[] = [];
const mockLimit = vi.fn((_limit?: number) => Promise.resolve(mockTargets));
const mockOrderBy = vi.fn((..._args: unknown[]) => ({ limit: mockLimit }));
const mockWhere = vi.fn((..._args: unknown[]) => ({ orderBy: mockOrderBy }));
const mockFrom = vi.fn((..._args: unknown[]) => ({ where: mockWhere }));
const mockSelect = vi.fn((..._args: unknown[]) => ({ from: mockFrom }));

vi.mock('@sentry/nextjs');

// Passthrough capturers so the mocked db chain ignores the conditions while we
// can still assert the retention predicate was built from the right column.
vi.mock('drizzle-orm', () => ({
  and: (...conds: unknown[]) => ({ __and: conds }),
  isNotNull: (column: unknown) => ({ __isNotNull: column }),
  lt: (column: unknown, value: unknown) => ({ __lt: [column, value] }),
  asc: (column: unknown) => ({ __asc: column }),
  sql: (strings: TemplateStringsArray, ...values: unknown[]) => ({
    __sql: strings.join('?'),
    values,
  }),
}));

vi.mock('./delete-account', () => ({
  cleanUpDeletedAccount: (...args: unknown[]) => mockCleanUpDeletedAccount(...args),
  retireOwnedLeftovers: (...args: unknown[]) => mockRetireOwnedLeftovers(...args),
}));

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: (...args: unknown[]) => mockSelect(...args),
    execute: (...args: unknown[]) => mockExecute(...args),
  },
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: { admin: { deleteUser: mockDeleteUser } },
  }),
}));

const NOW = new Date('2026-06-18T00:00:00.000Z');

describe('purgeDeletedAccounts', () => {
  beforeEach(() => {
    mockTargets = [];
    mockIncomplete = [];
    order.length = 0;
    mockLimit.mockImplementation((_limit?: number) => {
      order.push('select purge targets');
      return Promise.resolve(mockTargets);
    });
    mockDeleteUser.mockImplementation(async (id: string) => {
      order.push(`hard delete ${id}`);
      return { error: null };
    });
    mockCleanUpDeletedAccount.mockImplementation(async (_client: unknown, id: string) => {
      order.push(`recover ${id}`);
      return true;
    });
    mockRetireOwnedLeftovers.mockImplementation(async (id: string) => {
      order.push(`retire leftovers ${id}`);
    });
  });

  it('hard-deletes every eligible account and reports the count', async () => {
    mockTargets = [{ id: 'u1' }, { id: 'u2' }, { id: 'u3' }];

    const report = await purgeDeletedAccounts({ now: NOW });

    expect(mockDeleteUser).toHaveBeenCalledTimes(3);
    // Hard delete = no second argument (the soft-delete path passes `true`).
    expect(mockDeleteUser).toHaveBeenCalledWith('u1');
    expect(mockDeleteUser.mock.calls.every((c) => c.length === 1)).toBe(true);
    expect(report).toMatchObject({ purged: 3, failed: 0, scanned: 3, timedOut: false });
  });

  describe('recovery sweep for deletions whose cleanup failed', () => {
    it('selects profiles not marked deleted whose auth user is soft-deleted', async () => {
      await purgeDeletedAccounts({ now: NOW, maxPerRun: 50 });

      const query = mockExecute.mock.calls[0][0] as { __sql: string; values: unknown[] };
      const text = query.__sql.replace(/\s+/g, ' ');
      expect(text).toContain('join auth.users u on u.id = p.id');
      expect(text).toContain('where p.deleted_at is null and u.deleted_at is not null');
      expect(query.values).toEqual([50]);
    });

    it('re-runs the cleanup with the auth deletion time, before selecting purge targets', async () => {
      const authDeletedAt = '2026-04-01T00:00:00.000Z';
      mockIncomplete = [{ id: 'stuck', deleted_at: authDeletedAt }];

      const report = await purgeDeletedAccounts({ now: NOW });

      expect(mockCleanUpDeletedAccount).toHaveBeenCalledWith(
        expect.anything(),
        'stuck',
        new Date(authDeletedAt)
      );
      // A recovered account must already be visible to the eligibility query,
      // so it can be purged in this same run when its deletion is old enough.
      expect(order).toEqual(['recover stuck', 'select purge targets']);
      expect(report).toMatchObject({ recovered: 1, recoveryFailed: 0 });
    });

    it('counts an account whose cleanup fails again, leaving it for the next run', async () => {
      mockIncomplete = [
        { id: 'a', deleted_at: new Date('2026-06-01T00:00:00.000Z') },
        { id: 'b', deleted_at: new Date('2026-06-02T00:00:00.000Z') },
      ];
      mockCleanUpDeletedAccount.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

      const report = await purgeDeletedAccounts({ now: NOW });

      expect(report).toMatchObject({ recovered: 1, recoveryFailed: 1 });
    });

    it('stops at the wall-clock budget like the purge loop', async () => {
      mockIncomplete = [{ id: 'a', deleted_at: new Date('2026-06-01T00:00:00.000Z') }];

      const report = await purgeDeletedAccounts({ now: NOW, budgetMs: -1 });

      expect(mockCleanUpDeletedAccount).not.toHaveBeenCalled();
      expect(report).toMatchObject({ recovered: 0, recoveryFailed: 0, timedOut: true });
    });
  });

  describe('leftover retirement before each hard delete', () => {
    it('retires drafts and received likes before the hard delete makes them untraceable', async () => {
      mockTargets = [{ id: 'u1' }];

      await purgeDeletedAccounts({ now: NOW });

      expect(order).toEqual(['select purge targets', 'retire leftovers u1', 'hard delete u1']);
    });

    it('holds the hard delete back when the retirement fails, and carries on with the batch', async () => {
      mockTargets = [{ id: 'u1' }, { id: 'u2' }];
      mockRetireOwnedLeftovers.mockRejectedValueOnce(new Error('statement timeout'));
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const report = await purgeDeletedAccounts({ now: NOW });

      expect(mockDeleteUser).toHaveBeenCalledTimes(1);
      expect(mockDeleteUser).toHaveBeenCalledWith('u2');
      expect(report).toMatchObject({ purged: 1, failed: 1, scanned: 2 });
      errSpy.mockRestore();
    });
  });

  it('selects only accounts soft-deleted before now − retention', async () => {
    const report = await purgeDeletedAccounts({ now: NOW });

    const cutoff = new Date(NOW.getTime() - ACCOUNT_PURGE_RETENTION_MS);
    const whereArg = mockWhere.mock.calls[0][0] as {
      __and: [{ __isNotNull: unknown }, { __lt: [unknown, Date] }];
    };
    expect(whereArg.__and[0]).toEqual({ __isNotNull: profiles.deletedAt });
    expect(whereArg.__and[1].__lt[0]).toBe(profiles.deletedAt);
    expect(whereArg.__and[1].__lt[1].toISOString()).toBe(cutoff.toISOString());
    // Report echoes the same cutoff.
    expect(report.cutoff).toBe(cutoff.toISOString());
  });

  it('is best-effort: an errored delete is counted, not thrown, and the batch continues', async () => {
    mockTargets = [{ id: 'u1' }, { id: 'u2' }, { id: 'u3' }];
    mockDeleteUser
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: { message: 'boom' } })
      .mockResolvedValueOnce({ error: null });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const report = await purgeDeletedAccounts({ now: NOW });

    expect(mockDeleteUser).toHaveBeenCalledTimes(3);
    expect(report).toMatchObject({ purged: 2, failed: 1, scanned: 3 });
    errSpy.mockRestore();
  });

  it('is best-effort: a thrown delete is caught and the batch continues', async () => {
    mockTargets = [{ id: 'u1' }, { id: 'u2' }];
    mockDeleteUser
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ error: null });
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const report = await purgeDeletedAccounts({ now: NOW });

    expect(report).toMatchObject({ purged: 1, failed: 1, scanned: 2 });
    errSpy.mockRestore();
  });

  it('stops and flags timedOut when the wall-clock budget is exhausted', async () => {
    mockTargets = [{ id: 'u1' }, { id: 'u2' }];

    // A negative budget puts the deadline in the past, so the loop bails before
    // touching any account.
    const report = await purgeDeletedAccounts({ now: NOW, budgetMs: -1 });

    expect(mockDeleteUser).not.toHaveBeenCalled();
    expect(report).toMatchObject({ purged: 0, failed: 0, scanned: 2, timedOut: true });
  });

  it('passes maxPerRun as the query limit', async () => {
    await purgeDeletedAccounts({ now: NOW, maxPerRun: 50 });
    expect(mockLimit).toHaveBeenCalledWith(50);
  });
});
