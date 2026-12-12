import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

/**
 * A stand-in for the profiles table: the mocked query applies the real WHERE
 * clause's intent by checking which predicates it carries, then filters these
 * rows the way the database would.
 */
type Row = {
  id: string;
  username: string;
  deletedAt: Date | null;
  bannedAt: Date | null;
  profileVisibility: 'public' | 'private';
};
let rows: Row[] = [];
const whereClauses: string[] = [];

function render(query: SQL): string {
  return new PgDialect().sqlToQuery(query).sql.replace(/\s+/g, ' ');
}

function apply(where: SQL, username: string): Row[] {
  const text = render(where);
  whereClauses.push(text);
  return rows.filter(
    (row) =>
      row.username === username &&
      (!text.includes('"deleted_at" is null') || row.deletedAt === null) &&
      (!text.includes('"banned_at" is null') || row.bannedAt === null)
  );
}

let lookedUpUsername = '';

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: () => ({
      from: () => ({
        where: (where: SQL) => ({
          limit: async () => apply(where, lookedUpUsername),
        }),
      }),
    }),
  },
}));

vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => unknown) => fn,
}));

const { getProfileByUsername, findLiveProfileIdByUsername, getBlockTargetByUsername } =
  await import('./queries');

beforeEach(() => {
  rows = [
    { id: 'live', username: 'alice', deletedAt: null, bannedAt: null, profileVisibility: 'public' },
    {
      id: 'banned',
      username: 'mallory',
      deletedAt: null,
      bannedAt: new Date(),
      profileVisibility: 'public',
    },
    {
      id: 'deleted',
      username: 'gone',
      deletedAt: new Date(),
      bannedAt: null,
      profileVisibility: 'public',
    },
  ];
  whereClauses.length = 0;
});

describe('getProfileByUsername', () => {
  it('finds a live member', async () => {
    lookedUpUsername = 'alice';
    expect(await getProfileByUsername('alice')).toMatchObject({ id: 'live' });
  });

  it('does not find a banned member, so their profile pages are a 404', async () => {
    lookedUpUsername = 'mallory';
    expect(await getProfileByUsername('mallory')).toBeNull();
    expect(whereClauses[0]).toContain('"banned_at" is null');
  });

  it('does not find a deleted member', async () => {
    lookedUpUsername = 'gone';
    expect(await getProfileByUsername('gone')).toBeNull();
  });
});

describe('findLiveProfileIdByUsername', () => {
  it('returns the id of a live member', async () => {
    lookedUpUsername = 'alice';
    expect(await findLiveProfileIdByUsername('alice')).toBe('live');
  });

  it('does not find a banned member', async () => {
    lookedUpUsername = 'mallory';
    expect(await findLiveProfileIdByUsername('mallory')).toBeNull();
    expect(whereClauses[0]).toContain('"banned_at" is null');
  });

  it('does not find a deleted member', async () => {
    lookedUpUsername = 'gone';
    expect(await findLiveProfileIdByUsername('gone')).toBeNull();
  });
});

describe('getBlockTargetByUsername', () => {
  it('allows a suspended account to be blocked without making its profile public', async () => {
    lookedUpUsername = 'mallory';
    expect(await getBlockTargetByUsername('mallory')).toMatchObject({ id: 'banned' });
    expect(whereClauses[0]).not.toContain('"banned_at" is null');
    expect(await getProfileByUsername('mallory')).toBeNull();
  });
  it('excludes deleted accounts', async () => {
    lookedUpUsername = 'gone';
    expect(await getBlockTargetByUsername('gone')).toBeNull();
  });
});
