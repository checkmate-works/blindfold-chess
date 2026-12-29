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

// `list-all-auth-users` loads the real admin client for its default argument.
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));

const ANN = { id: 'by-email', email: 'Ann@example.com' };
const listUsers = vi.fn();
const adminClient = { auth: { admin: { listUsers } } } as unknown as SupabaseClient;

/** Answers the pages asked for, as Supabase Auth does. */
function signUp(users: { id: string; email: string }[]) {
  listUsers.mockImplementation(async ({ page, perPage }: { page: number; perPage: number }) => ({
    data: { users: users.slice((page - 1) * perPage, page * perPage) },
    error: null,
  }));
}

const queryOf = async (userFilter: string) =>
  new PgDialect().sqlToQuery(await userFilterCondition(adminClient, userFilter, topicPosts.userId));

beforeEach(() => {
  matchingProfiles.mockReset();
  signUp([ANN]);
});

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

it('finds an email however many users signed up before it', async () => {
  matchingProfiles.mockResolvedValue([]);
  const others = Array.from({ length: 1000 }, (_, i) => ({
    id: `user-${i}`,
    email: `user-${i}@example.com`,
  }));
  signUp([...others, ANN]);
  expect((await queryOf('ann')).params).toEqual(['by-email']);
});

it('fails instead of matching nobody when the users cannot be read', async () => {
  matchingProfiles.mockResolvedValue([]);
  listUsers.mockResolvedValue({ data: { users: [] }, error: { message: 'unavailable' } });
  await expect(queryOf('ann')).rejects.toThrow('unavailable');
});
