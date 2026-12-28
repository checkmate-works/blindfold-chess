import type { MobilePuzzleSort } from '@blindfold-chess/features/mobile-api';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { addTextCheckColumns } from '@/lib/db/__test-support__/text-check-columns';
import { positions, puzzleTextHashSql } from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { readOfferedProblem } from './offered-problem';
import { MOBILE_PUZZLES_PER_PAGE, listMobilePuzzleCatalog } from './puzzle-catalog';

// Runs only through `pnpm --filter web test:db`, against isolated copies of
// the tables in the local Supabase. `getBlockedUserIds` and the SQL of
// `offeredProblemsSql` both read `user_blocks`, so the real one is used.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  ...(await vi.importActual('@/lib/db/profile-select')),
  get db() {
    return state.db;
  },
}));

const schemaName = `mobile_puzzle_catalog_test_${randomUUID().replaceAll('-', '')}`;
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
  'profiles',
  'user_blocks',
  'content_reports',
  'likes',
  'topic_posts',
];

const viewer = randomUUID();
const author = randomUUID();
const FEN = '8/8/8/8/8/8/8/R3R3 w - - 0 1';
const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();

async function member(
  username: string | null,
  extra: { id?: string; visibility?: string; banned?: boolean } = {}
): Promise<string> {
  const id = extra.id ?? randomUUID();
  await client`
    INSERT INTO profiles (id, username, profile_visibility, banned_at)
    VALUES (${id}, ${username}, ${extra.visibility ?? 'public'},
            ${extra.banned ? new Date().toISOString() : null})`;
  return id;
}

let sequence = 0;

/** A puzzle by `userId`, newer than the one before; its text passes the check unless told otherwise. */
async function puzzle(
  userId: string | null,
  extra: { checked?: boolean; featured?: boolean; type?: string; deleted?: boolean } = {}
): Promise<string> {
  sequence += 1;
  const id = randomUUID();
  await client`
    INSERT INTO positions (id, user_id, type, fen, title, description, created_at, deleted_at)
    VALUES (${id}, ${userId}, ${extra.type ?? 'puzzle'}, ${FEN}, ${`Puzzle ${sequence}`},
            'White to move', ${at(sequence)}, ${extra.deleted ? new Date().toISOString() : null})`;
  await client`
    INSERT INTO puzzle_solutions (position_id, solution_moves)
    VALUES (${id}, ${JSON.stringify([{ san: 'Re8+', note: 'the back rank' }])}::jsonb)`;
  if (extra.checked !== false) {
    await (state.db as ReturnType<typeof drizzle>)
      .update(positions)
      .set({ contentCheckVerdict: 'passed', contentCheckHash: puzzleTextHashSql() })
      .where(eq(positions.id, id));
  }
  if (extra.featured) await client`INSERT INTO featured_puzzles (position_id) VALUES (${id})`;
  return id;
}

const like = (id: string, by: string) => client`
  INSERT INTO likes (user_id, target_type, target_id) VALUES (${by}, 'position', ${id})`;

const block = (blocker: string, blocked: string) => client`
  INSERT INTO user_blocks (blocker_id, blocked_id) VALUES (${blocker}, ${blocked})`;

const report = (id: string, status: 'open' | 'dismissed') => client`
  INSERT INTO content_reports (reporter_id, target_type, target_id, reason, content_hash,
                               status, resolved_at)
  VALUES (${viewer}, 'position', ${id}, 'spam', ${randomUUID()}, ${status},
          ${status === 'open' ? null : new Date().toISOString()})`;

const comment = (id: string, minute: number, passed = true) => client`
  INSERT INTO topic_posts (user_id, topic_type, topic_key, content, created_at,
                           content_check_verdict, content_check_hash)
  VALUES (${author}, 'position_puzzle', ${id}, 'nice', ${at(minute)}, ${passed ? 'passed' : null},
          ${passed ? client`encode(sha256(convert_to('nice', 'UTF8')), 'hex')` : null})`;

const list = (sort: MobilePuzzleSort = 'new', page = 1) =>
  listMobilePuzzleCatalog(viewer, { sort, page });
const listedIds = async (sort: MobilePuzzleSort = 'new') =>
  (await list(sort)).puzzles.map((row) => row.id);

describe('the puzzle catalog in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    for (const table of TABLES) {
      await client`CREATE TABLE ${client(table)} (LIKE ${client(`public.${table}`)} INCLUDING ALL)`;
    }
    await addTextCheckColumns(client, ['positions', 'topic_posts']);
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    for (const table of TABLES) await client`TRUNCATE ${client(table)}`;
    await member('viewer', { id: viewer });
    await member('author', { id: author });
  });
  afterAll(async () => {
    await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it("sends another member's checked puzzle with its author, likes and checked comments", async () => {
    const id = await puzzle(author);
    await like(id, viewer);
    await like(id, author);
    await comment(id, 1);
    await comment(id, 2, false);

    expect(await list()).toEqual({
      puzzles: [
        {
          id,
          title: expect.stringMatching(/^Puzzle /),
          fen: FEN,
          description: 'White to move',
          createdAt: expect.stringMatching(/^2026-01-01T/),
          author: { userId: author, username: 'author', displayName: null, avatarUrl: null },
          self: false,
          checked: true,
          likeCount: 2,
          liked: true,
          commentCount: 1,
        },
      ],
      page: 1,
      hasMore: false,
    });
  });

  it('leaves out every puzzle of another member that fails a rule, and does not open it either', async () => {
    const shown = await puzzle(author);
    const blocked = await member('blocked');
    const blocker = await member('blocker');
    await block(viewer, blocked);
    await block(blocker, viewer);
    const hidden = [
      await puzzle(author, { checked: false }),
      await puzzle(author, { deleted: true }),
      await puzzle(author, { type: 'memory' }),
      await puzzle(null),
      await puzzle(await member('private', { visibility: 'private' })),
      await puzzle(await member('banned', { banned: true })),
      await puzzle(blocked),
      await puzzle(blocker),
    ];
    const reported = await puzzle(author);
    await report(reported, 'open');
    const dismissed = await puzzle(author);
    await report(dismissed, 'dismissed');

    expect(await listedIds()).toEqual([dismissed, shown]);
    expect((await readOfferedProblem('puzzle', shown, viewer))?.id).toBe(shown);
    for (const id of [...hidden, reported]) {
      expect(await readOfferedProblem('puzzle', id, viewer)).toBeNull();
    }
  });

  it.each([
    ['title', client`UPDATE positions SET title = 'Renamed'`],
    ['description', client`UPDATE positions SET description = 'Reworded'`],
    ['notes', client`UPDATE puzzle_solutions SET solution_moves = '[{"san":"Re8+","note":"x"}]'`],
  ])('stops sending a checked puzzle once its %s changed', async (_field, edit) => {
    const id = await puzzle(author);
    expect(await listedIds()).toEqual([id]);
    await edit;
    expect(await listedIds()).toEqual([]);
  });

  it("opens a member's puzzle to registered members only", async () => {
    const id = await puzzle(author);

    expect(await readOfferedProblem('puzzle', id)).toBeNull();
    expect(await readOfferedProblem('puzzle', id, randomUUID())).toBeNull();
    const suspended = await member('suspended', { banned: true });
    expect(await readOfferedProblem('puzzle', id, suspended)).toBeNull();
  });

  it("still needs an operator to feature another member's position-memory problem", async () => {
    const id = await puzzle(author, { type: 'memory' });
    expect(await readOfferedProblem('memory', id, viewer)).toBeNull();
    await client`INSERT INTO featured_memory_positions (position_id) VALUES (${id})`;
    expect((await readOfferedProblem('memory', id, viewer))?.id).toBe(id);
  });

  it("sends the viewer's own puzzle at once, unchecked until others are shown it", async () => {
    const waiting = await puzzle(viewer, { checked: false });
    const featured = await puzzle(viewer, { checked: false, featured: true });

    expect((await list()).puzzles).toEqual([
      expect.objectContaining({ id: featured, self: true, author: null, checked: true }),
      expect.objectContaining({ id: waiting, self: true, author: null, checked: false }),
    ]);
  });

  it('lists a featured puzzle whatever its check says, but not for who blocked its author or reported it', async () => {
    const gone = await puzzle(null, { featured: true, checked: false });
    const blocked = await member('blocked');
    await block(viewer, blocked);
    await puzzle(blocked, { featured: true });
    await report(await puzzle(author, { featured: true }), 'open');

    expect((await list()).puzzles).toEqual([
      expect.objectContaining({ id: gone, author: null, self: false, checked: true }),
    ]);
  });

  it('orders by submission, by likes and by the latest comment', async () => {
    const [oldest, middle, newest] = [
      await puzzle(author),
      await puzzle(author),
      await puzzle(author),
    ];
    await like(middle, viewer);
    await comment(middle, 500);
    await comment(oldest, 501);

    expect(await listedIds('new')).toEqual([newest, middle, oldest]);
    expect(await listedIds('popular')).toEqual([middle, newest, oldest]);
    expect(await listedIds('active')).toEqual([oldest, middle, newest]);
  });

  it('pages without repeating or dropping a puzzle, even of the same instant', async () => {
    for (let i = 0; i <= MOBILE_PUZZLES_PER_PAGE; i += 1) await puzzle(author);
    await client`UPDATE positions SET created_at = ${at(0)}`;

    for (const sort of ['new', 'popular', 'active'] as const) {
      const first = await list(sort);
      const second = await list(sort, 2);
      expect([first.hasMore, second.hasMore]).toEqual([true, false]);
      expect(new Set([...first.puzzles, ...second.puzzles].map((row) => row.id)).size).toBe(
        MOBILE_PUZZLES_PER_PAGE + 1
      );
    }
  });
});
