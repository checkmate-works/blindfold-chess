import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { addTextCheckColumns } from '@/lib/db/__test-support__/text-check-columns';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { readOfferedProblem } from './offered-problem';
import {
  MOBILE_OWN_PROBLEMS_PER_PAGE,
  countOwnPublished,
  listOwnMobileProblems,
} from './own-problems';
import { loadMobileProblemAuthor } from './problem-author';

// Runs only through `pnpm --filter web test:db`, against isolated copies of
// the tables in the local Supabase.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/moderation/block', () => ({ getBlockedUserIds: async () => [] }));
// Which chunks are the member's own is the chunks suite's subject.
vi.mock('./chunks', () => ({ countOwnMobileChunks: async () => 3 }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `mobile_own_problems_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const TABLES = [
  'positions',
  'position_content_revisions',
  'position_edit_requests',
  'puzzle_solutions',
  'featured_puzzles',
  'featured_memory_positions',
  'profiles',
  'likes',
  'topic_posts',
  'games',
  'user_blocks',
  'content_reports',
];
const me = randomUUID();
const other = randomUUID();

let sequence = 0;
/** A position by `userId`; each one is newer than the one before. */
async function position(
  userId: string,
  extra: { type?: string; deleted?: boolean } = {}
): Promise<string> {
  sequence += 1;
  const id = randomUUID();
  await client`
    INSERT INTO positions (id, user_id, type, fen, title, created_at, deleted_at)
    VALUES (${id}, ${userId}, ${extra.type ?? 'puzzle'}, '8/8/8/8/8/8/8/8 w - - 0 1',
            ${`Problem ${sequence}`}, ${new Date(Date.UTC(2026, 0, 1, 0, sequence)).toISOString()},
            ${extra.deleted ? new Date().toISOString() : null})`;
  return id;
}

describe('own problems in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    for (const table of TABLES) {
      await client`CREATE TABLE ${client(table)} (LIKE ${client(`public.${table}`)} INCLUDING ALL)`;
    }
    await addTextCheckColumns(client, ['positions', 'position_edit_requests']);
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    for (const table of TABLES) await client`TRUNCATE ${client(table)}`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it("lists the member's live problems of the kind, newest first, with their counts", async () => {
    const older = await position(me);
    const newer = await position(me);
    await position(me, { deleted: true });
    await position(me, { type: 'memory' });
    await position(other);
    await client`INSERT INTO likes (user_id, target_type, target_id)
                 VALUES (${other}, 'position', ${older})`;

    const page = await listOwnMobileProblems(me, 'puzzle', 1);

    expect(page.problems.map((p) => [p.id, p.likeCount, p.commentCount])).toEqual([
      [newer, 0, 0],
      [older, 1, 0],
    ]);
    expect(page.hasMore).toBe(false);
  });

  it('pages without repeating or dropping a problem', async () => {
    for (let i = 0; i <= MOBILE_OWN_PROBLEMS_PER_PAGE; i += 1) await position(me);

    const first = await listOwnMobileProblems(me, 'puzzle', 1);
    const second = await listOwnMobileProblems(me, 'puzzle', 2);

    expect(first.hasMore).toBe(true);
    expect(second.hasMore).toBe(false);
    expect(new Set([...first.problems, ...second.problems].map((p) => p.id)).size).toBe(
      MOBILE_OWN_PROBLEMS_PER_PAGE + 1
    );
  });

  it('counts each kind', async () => {
    await position(me);
    await position(me);
    await position(me, { type: 'memory' });
    await position(other);

    expect(await countOwnPublished(me)).toEqual({
      puzzles: 2,
      memoryPositions: 1,
      games: 0,
      chunks: 3,
    });
  });

  it('offers an unfeatured problem to its author alone, and a featured one to everyone', async () => {
    const id = await position(me);

    expect(await readOfferedProblem('puzzle', id)).toBeNull();
    expect(await readOfferedProblem('puzzle', id, other)).toBeNull();
    expect(await loadMobileProblemAuthor(other, 'puzzle', id)).toBeUndefined();
    expect((await readOfferedProblem('puzzle', id, me))?.id).toBe(id);
    expect(await readOfferedProblem('memory', id, me)).toBeNull();
    expect(await loadMobileProblemAuthor(me, 'puzzle', id)).toEqual({
      author: null,
      self: true,
      pendingEditRequests: 0,
    });

    await client`INSERT INTO featured_puzzles (position_id) VALUES (${id})`;
    expect((await readOfferedProblem('puzzle', id))?.id).toBe(id);
  });

  it('does not offer a deleted problem to its author', async () => {
    const id = await position(me, { deleted: true });
    expect(await readOfferedProblem('puzzle', id, me)).toBeNull();
  });
});
