import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

/**
 * A `db` double that keeps the follow pairs it was given, so a repeated
 * follow or unfollow meets the state the first one left, as the unique
 * constraint would make it. The username lookup returns `selectRows` and
 * records its condition.
 */
const fake = vi.hoisted(() => ({
  follows: new Set<string>(),
  selectRows: [] as unknown[],
  lookups: [] as unknown[],
}));

vi.mock('@/lib/db', async () => {
  const schema = await actualDbSchema();
  const db = {
    insert: () => ({
      values: (v: { followerId: string; followingId: string }) => ({
        onConflictDoNothing: () => ({
          returning: async () => {
            const pair = `${v.followerId}>${v.followingId}`;
            if (fake.follows.has(pair)) return [];
            fake.follows.add(pair);
            return [{ id: pair }];
          },
        }),
      }),
    }),
    delete: () => ({
      where: (condition: unknown) => ({
        returning: async () => {
          const { params } = new PgDialect().sqlToQuery(condition as never);
          const pair = `${params[0]}>${params[1]}`;
          return fake.follows.delete(pair) ? [{ id: pair }] : [];
        },
      }),
    }),
    select: () => ({
      from: () => ({
        where: (condition: unknown) => {
          fake.lookups.push(condition);
          return { limit: async () => fake.selectRows };
        },
      }),
    }),
  };
  return { ...schema, db };
});

const logActivityEvent = vi.fn();
vi.mock('@/lib/users/activity-log', () => ({
  logActivityEvent: (...args: unknown[]) => logActivityEvent(...args),
}));

const createNotification = vi.fn();
vi.mock('@/lib/notifications/notification', () => ({
  createNotification: (...args: unknown[]) => createNotification(...args),
}));

const { followUser, unfollowUser, unfollowByUsername } = await import('./follow-write');

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const UNFOLLOW_LOG = { userId: ME, action: 'unfollow', targetType: 'user', targetId: OTHER };

describe('follow-write', () => {
  beforeEach(() => {
    fake.follows = new Set();
    fake.selectRows = [];
    fake.lookups = [];
    logActivityEvent.mockReset();
    createNotification.mockReset();
  });

  describe('followUser', () => {
    it('logs the follow and notifies the followed member', async () => {
      expect(await followUser(ME, OTHER)).toEqual({ changed: true });

      expect(fake.follows).toEqual(new Set([`${ME}>${OTHER}`]));
      expect(logActivityEvent).toHaveBeenCalledExactlyOnceWith({
        userId: ME,
        action: 'follow',
        targetType: 'user',
        targetId: OTHER,
      });
      expect(createNotification).toHaveBeenCalledExactlyOnceWith({
        userId: OTHER,
        actorId: ME,
        type: 'follow',
        targetType: 'user',
        targetId: OTHER,
      });
    });

    it('neither logs nor notifies again when the member is already followed', async () => {
      await followUser(ME, OTHER);

      expect(await followUser(ME, OTHER)).toEqual({ changed: false });
      expect(fake.follows.size).toBe(1);
      expect(logActivityEvent).toHaveBeenCalledTimes(1);
      expect(createNotification).toHaveBeenCalledTimes(1);
    });
  });

  describe('unfollowUser', () => {
    it('removes the follow and logs it, without a notification', async () => {
      fake.follows.add(`${ME}>${OTHER}`);

      expect(await unfollowUser(ME, OTHER)).toEqual({ changed: true });
      expect(fake.follows.size).toBe(0);
      expect(logActivityEvent).toHaveBeenCalledExactlyOnceWith(UNFOLLOW_LOG);
      expect(createNotification).not.toHaveBeenCalled();
    });

    it("logs nothing when there is no follow, and leaves the other member's follow alone", async () => {
      fake.follows.add(`${OTHER}>${ME}`);

      expect(await unfollowUser(ME, OTHER)).toEqual({ changed: false });
      expect(fake.follows.has(`${OTHER}>${ME}`)).toBe(true);
      expect(logActivityEvent).not.toHaveBeenCalled();
    });
  });

  describe('unfollowByUsername', () => {
    it('unfollows the member of that name, asking nothing about their visibility', async () => {
      fake.follows.add(`${ME}>${OTHER}`);
      fake.selectRows = [{ id: OTHER }];

      expect(await unfollowByUsername(ME, 'alice')).toEqual({ changed: true });
      expect(fake.follows.size).toBe(0);
      expect(logActivityEvent).toHaveBeenCalledExactlyOnceWith(UNFOLLOW_LOG);

      // The username is the whole condition: a private, suspended or deleted
      // member is found as well.
      expect(fake.lookups).toHaveLength(1);
      const { sql, params } = new PgDialect().sqlToQuery(fake.lookups[0] as never);
      expect(sql).toBe('"profiles"."username" = $1');
      expect(params).toEqual(['alice']);
    });

    it('changes nothing for a username nobody has', async () => {
      fake.follows.add(`${ME}>${OTHER}`);

      expect(await unfollowByUsername(ME, 'nobody')).toEqual({ changed: false });
      expect(fake.follows.size).toBe(1);
      expect(logActivityEvent).not.toHaveBeenCalled();
    });
  });
});
