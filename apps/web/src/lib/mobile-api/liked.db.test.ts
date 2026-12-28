import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { addTextCheckColumns } from '@/lib/db/__test-support__/text-check-columns';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { MOBILE_LIKED_PROBLEMS_PER_PAGE, latestMobileLike, listLikedMobileProblems } from './liked';

// Runs only through `pnpm --filter web test:db`, against isolated copies of
// the tables in the local Supabase. Which liked games are shown is the shared
// games suite's subject, and which liked chunks the chunks suite's; here only
// when the latest of each was liked matters.
const state = vi.hoisted(() => ({
  db: undefined as unknown,
  gameLikedAt: undefined as Date | undefined,
  chunkLikedAt: undefined as Date | undefined,
  postLikedAt: undefined as Date | undefined,
}));
vi.mock('server-only', () => ({}));
vi.mock('./shared-games', () => ({ latestLikedSharedGameAt: async () => state.gameLikedAt }));
vi.mock('./chunks', () => ({ latestLikedChunkAt: async () => state.chunkLikedAt }));
vi.mock('./topic-posts', () => ({ latestLikedTopicPostAt: async () => state.postLikedAt }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `mobile_liked_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const TABLES = [
  'positions',
  'puzzle_solutions',
  'featured_puzzles',
  'featured_memory_positions',
  'likes',
  'profiles',
  'user_blocks',
  'content_reports',
];
const me = randomUUID();
const other = randomUUID();
const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));

async function problem(
  extra: { by?: string; type?: 'puzzle' | 'memory'; featured?: boolean; deleted?: boolean } = {}
): Promise<string> {
  const id = randomUUID();
  const type = extra.type ?? 'puzzle';
  await client`
    INSERT INTO positions (id, user_id, type, fen, title, deleted_at)
    VALUES (${id}, ${extra.by ?? other}, ${type}, '8/8/8/8/8/8/8/8 w - - 0 1', 'Problem',
            ${extra.deleted ? new Date().toISOString() : null})`;
  if (extra.featured !== false) {
    const table = type === 'puzzle' ? 'featured_puzzles' : 'featured_memory_positions';
    await client`INSERT INTO ${client(table)} (position_id) VALUES (${id})`;
  }
  return id;
}

const like = (id: string, minute: number, by = me) => client`
  INSERT INTO likes (user_id, target_type, target_id, created_at)
  VALUES (${by}, 'position', ${id}, ${at(minute).toISOString()})`;

const likedIds = async (kind: 'puzzle' | 'memory' = 'puzzle') =>
  (await listLikedMobileProblems(me, kind, 1)).problems.map((p) => p.id);

describe('liked problems in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    for (const table of TABLES) {
      await client`CREATE TABLE ${client(table)} (LIKE ${client(`public.${table}`)} INCLUDING ALL)`;
    }
    await addTextCheckColumns(client, ['positions']);
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    state.gameLikedAt = undefined;
    state.chunkLikedAt = undefined;
    state.postLikedAt = undefined;
    for (const table of TABLES) await client`TRUNCATE ${client(table)}`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it("lists the member's likes of the kind, the latest like first", async () => {
    const [first, second, memory, notMine] = [
      await problem(),
      await problem(),
      await problem({ type: 'memory' }),
      await problem(),
    ];
    await like(first, 2);
    await like(second, 1);
    await like(memory, 3);
    await like(notMine, 4, other);

    expect(await likedIds()).toEqual([first, second]);
    expect(await likedIds('memory')).toEqual([memory]);
  });

  it("leaves out another member's unfeatured problem and a deleted one, not the member's own", async () => {
    const unfeatured = await problem({ featured: false });
    const deleted = await problem({ deleted: true });
    const own = await problem({ by: me, featured: false });
    for (const id of [unfeatured, deleted, own]) await like(id, 1);

    expect(await likedIds()).toEqual([own]);
  });

  it('pages without repeating or dropping a problem', async () => {
    // One moment for all, so only the tie-break keeps the pages apart.
    for (let i = 0; i <= MOBILE_LIKED_PROBLEMS_PER_PAGE; i += 1) await like(await problem(), 1);

    const first = await listLikedMobileProblems(me, 'puzzle', 1);
    const second = await listLikedMobileProblems(me, 'puzzle', 2);

    expect([first.hasMore, second.hasMore]).toEqual([true, false]);
    expect(new Set([...first.problems, ...second.problems].map((p) => p.id)).size).toBe(
      MOBILE_LIKED_PROBLEMS_PER_PAGE + 1
    );
  });

  it('names the kind of the latest like that is listed', async () => {
    expect(await latestMobileLike(me)).toEqual({ kind: null });

    await like(await problem(), 1);
    await like(await problem({ type: 'memory' }), 2);
    await like(await problem({ featured: false }), 9);
    expect(await latestMobileLike(me)).toEqual({ kind: 'memoryPosition' });

    state.gameLikedAt = at(3);
    expect(await latestMobileLike(me)).toEqual({ kind: 'sharedGame' });
    state.postLikedAt = at(4);
    expect(await latestMobileLike(me)).toEqual({ kind: 'topicPost' });

    state.chunkLikedAt = at(5);
    expect(await latestMobileLike(me)).toEqual({ kind: 'chunk' });
  });
});
