import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

/**
 * A `db` double that keeps the block pairs it was given, so a repeated block
 * or unblock meets the state the first one left, as the unique constraint
 * would make it. Follow deletes are recorded; reads return `selectRows`.
 */
const fake = vi.hoisted(() => ({
  blocks: new Set<string>(),
  followDeletes: [] as unknown[],
  selectRows: [] as unknown[],
  failFollowDelete: false,
  tables: {} as { userFollows?: unknown },
}));

vi.mock('@/lib/db', async () => {
  const schema = await actualDbSchema();
  fake.tables.userFollows = schema.userFollows;
  const { mockChain } = await import('@/lib/db/__test-support__/query-chain');
  const db = {
    transaction: async (run: (tx: unknown) => Promise<unknown>) => {
      const before = new Set(fake.blocks);
      try {
        return await run(db);
      } catch (error) {
        fake.blocks = before;
        throw error;
      }
    },
    insert: () => ({
      values: (v: { blockerId: string; blockedId: string }) => ({
        onConflictDoNothing: () => ({
          returning: async () => {
            const pair = `${v.blockerId}>${v.blockedId}`;
            if (fake.blocks.has(pair)) return [];
            fake.blocks.add(pair);
            return [{ id: pair }];
          },
        }),
      }),
    }),
    delete: (table: unknown) => ({
      where: (condition: unknown) => {
        if (table === fake.tables.userFollows) {
          if (fake.failFollowDelete) return Promise.reject(new Error('follows failed'));
          fake.followDeletes.push(condition);
          return Promise.resolve();
        }
        return {
          returning: async () => {
            const { params } = new PgDialect().sqlToQuery(condition as never);
            const pair = `${params[0]}>${params[1]}`;
            return fake.blocks.delete(pair) ? [{ id: pair }] : [];
          },
        };
      },
    }),
    select: () => mockChain(fake.selectRows),
  };
  return { ...schema, db };
});

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

const logActivityEvent = vi.fn();
vi.mock('@/lib/users/activity-log', () => ({
  logActivityEvent: (...args: unknown[]) => logActivityEvent(...args),
}));

const { blockUser, unblockUser, listBlockedPlayers, blockTargetExists, logBlockChange } =
  await import('./block-write');

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

describe('block-write', () => {
  beforeEach(() => {
    fake.blocks = new Set();
    fake.followDeletes = [];
    fake.selectRows = [];
    fake.failFollowDelete = false;
    logActivityEvent.mockReset();
  });

  describe('blockUser', () => {
    it('severs follows both ways, tells the operator and logs a block the first time only, so a repeat changes nothing', async () => {
      expect(await blockUser(ME, OTHER)).toEqual({ changed: true });
      expect(await blockUser(ME, OTHER)).toEqual({ changed: false });

      // One notification for the admin inbox, saying that a block happened
      // and not between whom.
      expect(notifyAdmins).toHaveBeenCalledTimes(1);
      expect(notifyAdmins.mock.calls[0]![1]).toEqual({ kind: 'member_block' });

      expect(fake.followDeletes).toHaveLength(1);
      const { sql, params } = new PgDialect().sqlToQuery(fake.followDeletes[0] as never);
      expect(sql).toMatch(/ or /);
      expect(params).toEqual([ME, OTHER, OTHER, ME]);
      expect(logActivityEvent).toHaveBeenCalledTimes(1);
      expect(logActivityEvent).toHaveBeenCalledWith({
        userId: ME,
        action: 'block',
        targetType: 'user',
        targetId: OTHER,
      });
    });

    // The insert and the follow cut are one transaction: otherwise a retry
    // after a failed cut would find the block present and never cut.
    it('leaves no block behind when the follows cannot be severed, so a retry severs them', async () => {
      fake.failFollowDelete = true;
      await expect(blockUser(ME, OTHER)).rejects.toThrow('follows failed');
      expect(fake.blocks.size).toBe(0);
      expect(logActivityEvent).not.toHaveBeenCalled();

      fake.failFollowDelete = false;
      expect(await blockUser(ME, OTHER)).toEqual({ changed: true });
      expect(fake.followDeletes).toHaveLength(1);
    });
  });

  // The notification is part of the same transaction: a block the operator
  // was not told of must not be left standing, since a retry would find it
  // there and never tell them.
  describe('blockUser when the notification cannot be written', () => {
    it('leaves no block behind, so a retry notifies', async () => {
      notifyAdmins.mockRejectedValueOnce(new Error('inbox failed'));
      await expect(blockUser(ME, OTHER)).rejects.toThrow('inbox failed');
      expect(fake.blocks.size).toBe(0);
      expect(logActivityEvent).not.toHaveBeenCalled();

      expect(await blockUser(ME, OTHER)).toEqual({ changed: true });
      expect(notifyAdmins).toHaveBeenCalledTimes(2);
    });
  });

  describe('unblockUser', () => {
    it('lifts the block and logs an unblock', async () => {
      await blockUser(ME, OTHER);
      logActivityEvent.mockReset();

      expect(await unblockUser(ME, OTHER)).toEqual({ changed: true });
      expect(fake.blocks.size).toBe(0);
      expect(logActivityEvent).toHaveBeenCalledWith({
        userId: ME,
        action: 'unblock',
        targetType: 'user',
        targetId: OTHER,
      });
    });

    it('writes no notification: the operator is told of blocks, not of their lifting', async () => {
      await blockUser(ME, OTHER);
      notifyAdmins.mockClear();
      await unblockUser(ME, OTHER);
      expect(notifyAdmins).not.toHaveBeenCalled();
    });

    it('succeeds without logging when there is no block to lift', async () => {
      expect(await unblockUser(ME, OTHER)).toEqual({ changed: false });
      expect(logActivityEvent).not.toHaveBeenCalled();
    });

    it("does not lift the other member's block on the caller", async () => {
      await blockUser(OTHER, ME);

      expect(await unblockUser(ME, OTHER)).toEqual({ changed: false });
      expect(fake.blocks.has(`${OTHER}>${ME}`)).toBe(true);
    });
  });

  describe('logBlockChange', () => {
    it('logs the web toggle in the same shape as the API', () => {
      logBlockChange(ME, OTHER, false);
      expect(logActivityEvent).toHaveBeenCalledWith({
        userId: ME,
        action: 'unblock',
        targetType: 'user',
        targetId: OTHER,
      });
    });
  });

  describe('blockTargetExists', () => {
    it('is true when a live profile is found and false otherwise', async () => {
      fake.selectRows = [{ id: OTHER }];
      expect(await blockTargetExists(OTHER)).toBe(true);
      fake.selectRows = [];
      expect(await blockTargetExists(OTHER)).toBe(false);
    });
  });

  describe('listBlockedPlayers', () => {
    it('lists each blocked member with the time as ISO 8601, and no names for a hidden one', async () => {
      fake.selectRows = [
        {
          userId: OTHER,
          username: 'other',
          displayName: 'Other',
          blockedAt: new Date('2026-12-01T10:00:00Z'),
        },
        {
          userId: ME,
          username: null,
          displayName: null,
          blockedAt: new Date('2026-11-01T10:00:00Z'),
        },
      ];

      expect(await listBlockedPlayers(ME)).toEqual([
        {
          userId: OTHER,
          username: 'other',
          displayName: 'Other',
          blockedAt: '2026-12-01T10:00:00.000Z',
        },
        { userId: ME, username: null, displayName: null, blockedAt: '2026-11-01T10:00:00.000Z' },
      ]);
    });
  });
});
