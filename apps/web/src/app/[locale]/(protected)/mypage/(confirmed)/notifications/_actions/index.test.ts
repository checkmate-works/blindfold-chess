import { type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

const set = vi.fn();
const where = vi.fn<(cond: SQL) => Promise<void>>(async () => undefined);
const update = vi.fn(() => ({
  set: (values: unknown) => {
    set(values);
    return { where };
  },
}));

vi.mock('@/lib/db', async () => ({ ...(await actualDbSchema()), db: { update } }));
vi.mock('@/lib/moderation/block');
vi.mock('@/lib/auth', () => ({
  getAuthenticatedUser: async () => ({ id: 'user-1' }),
  getOptionalUser: async () => ({ id: 'user-1' }),
}));

const { markAllAsRead } = await import('./index');

/** The condition of the one UPDATE that ran. */
function updatedRows() {
  expect(where).toHaveBeenCalledTimes(1);
  return new PgDialect().sqlToQuery(where.mock.calls[0][0]);
}

beforeEach(() => {
  update.mockClear();
  set.mockClear();
  where.mockClear();
});

describe('markAllAsRead', () => {
  it("reads the user's own notifications other than announcements on the personal tab", async () => {
    await markAllAsRead('personal');

    expect(set).toHaveBeenCalledWith({ isRead: true });
    const { sql, params } = updatedRows();
    expect(sql).toContain('"notifications"."user_id" = $1');
    expect(sql).toContain('"notifications"."type" <> $3');
    expect(params).toEqual(['user-1', false, 'announcement']);
  });

  it('reads only announcement notifications on the announcements tab', async () => {
    await markAllAsRead('announcements');

    const { sql, params } = updatedRows();
    expect(sql).toContain('"notifications"."type" = $3');
    expect(params).toEqual(['user-1', false, 'announcement']);
  });

  it.each([undefined, null, '', 'all', 'toString', ['personal']])(
    'changes nothing for the unknown tab %j',
    async (tab) => {
      await markAllAsRead(tab as never);

      expect(update).not.toHaveBeenCalled();
    }
  );
});
