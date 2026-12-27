import type { SupabaseClient } from '@supabase/supabase-js';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, expect, it, vi } from 'vitest';

import { topicPosts } from '@/lib/db/schema';

import { userFilterCondition } from './resolve-user-filter';

const { matchingProfiles } = vi.hoisted(() => ({
  matchingProfiles: vi.fn<(where: SQL) => Promise<{ id: string }[]>>(),
}));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  db: { select: () => ({ from: () => ({ where: matchingProfiles }) }) },
}));

const adminClient = {
  auth: {
    admin: {
      listUsers: async () => ({ data: { users: [{ id: 'by-email', email: 'Ann@example.com' }] } }),
    },
  },
} as unknown as SupabaseClient;

const queryOf = async (userFilter: string) =>
  new PgDialect().sqlToQuery(await userFilterCondition(adminClient, userFilter, topicPosts.userId));

beforeEach(() => matchingProfiles.mockReset());

it('matches the users found by name and by email', async () => {
  matchingProfiles.mockResolvedValue([{ id: 'by-name' }]);
  expect((await queryOf('ann')).params).toEqual(['by-name', 'by-email']);
});

it('takes the filter literally, wildcard characters included', async () => {
  matchingProfiles.mockResolvedValue([]);
  await queryOf('player_1%');
  const [where] = matchingProfiles.mock.calls[0];
  expect(new PgDialect().sqlToQuery(where).params).toEqual(Array(2).fill('%player\\_1\\%%'));
});

it('is false for every row when nobody matches', async () => {
  matchingProfiles.mockResolvedValue([]);
  expect((await queryOf('nobody')).sql).toBe('false');
});
