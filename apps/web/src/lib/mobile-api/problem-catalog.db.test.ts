import type { MobileProblemSort } from '@blindfold-chess/features/mobile-api';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { addTextCheckColumns } from '@/lib/db/__test-support__/text-check-columns';
import { positions, problemTextHashSql } from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';
import type { PositionKind } from '@/lib/positions/kind';

import { readOfferedProblem } from './offered-problem';
import { MOBILE_PROBLEMS_PER_PAGE, listMobileProblemCatalog } from './problem-catalog';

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

const schemaName = `mobile_problem_catalog_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const TABLES = [
  'positions',
  'position_content_revisions',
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

/** The kind under test: every rule holds for both. */
let kind: PositionKind = 'puzzle';

/** A problem of the kind by `userId`, newer than the one before; its text passes the check unless told otherwise. */
async function problem(
  userId: string | null,
  extra: { checked?: boolean; featured?: boolean; type?: string; deleted?: boolean } = {}
): Promise<string> {
  sequence += 1;
  const id = randomUUID();
  const type = extra.type ?? kind;
  await client`
    INSERT INTO positions (id, user_id, type, fen, title, description, created_at, deleted_at)
    VALUES (${id}, ${userId}, ${type}, ${FEN}, ${`Problem ${sequence}`},
            'White to move', ${at(sequence)}, ${extra.deleted ? new Date().toISOString() : null})`;
  if (type === 'puzzle') {
    await client`
    INSERT INTO puzzle_solutions (position_id, solution_moves)
    VALUES (${id}, ${JSON.stringify([{ san: 'Re8+', note: 'the back rank' }])}::jsonb)`;
  }
  if (extra.checked !== false) {
    await (state.db as ReturnType<typeof drizzle>)
      .update(positions)
      .set({ contentCheckVerdict: 'passed', contentCheckHash: problemTextHashSql() })
      .where(eq(positions.id, id));
  }
  if (extra.featured) {
    const table = type === 'puzzle' ? 'featured_puzzles' : 'featured_memory_positions';
    await client`INSERT INTO ${client(table)} (position_id) VALUES (${id})`;
  }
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
  VALUES (${author}, ${kind === 'puzzle' ? 'position_puzzle' : 'position_memory'}, ${id}, 'nice', ${at(minute)}, ${passed ? 'passed' : null},
          ${passed ? client`encode(sha256(convert_to('nice', 'UTF8')), 'hex')` : null})`;

const list = (sort: MobileProblemSort = 'new', page = 1) =>
  listMobileProblemCatalog(viewer, kind, { sort, page });
const listedIds = async (sort: MobileProblemSort = 'new') =>
  (await list(sort)).problems.map((row) => row.id);

// One schema and one connection for both kinds' runs.
beforeAll(async () => {
  await client`CREATE SCHEMA ${client(schemaName)}`;
  for (const table of TABLES) {
    await client`CREATE TABLE ${client(table)} (LIKE ${client(`public.${table}`)} INCLUDING ALL)`;
  }
  await addTextCheckColumns(client, ['positions', 'topic_posts']);
  state.db = drizzle(client);
});
afterAll(async () => {
  await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
  await client.end();
});

describe.each(['puzzle', 'memory'] as const)('the %s catalog in PostgreSQL', (kindUnderTest) => {
  beforeEach(async () => {
    kind = kindUnderTest;
    for (const table of TABLES) await client`TRUNCATE ${client(table)}`;
    await member('viewer', { id: viewer });
    await member('author', { id: author });
  });
  it("sends another member's checked problem with its author, likes and checked comments", async () => {
    const id = await problem(author);
    await like(id, viewer);
    await like(id, author);
    await comment(id, 1);
    await comment(id, 2, false);

    expect(await list()).toEqual({
      problems: [
        {
          id,
          title: expect.stringMatching(/^Problem /),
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

  it('leaves out every problem of another member that fails a rule, and does not open it either', async () => {
    const shown = await problem(author);
    const blocked = await member('blocked');
    const blocker = await member('blocker');
    await block(viewer, blocked);
    await block(blocker, viewer);
    const hidden = [
      await problem(author, { checked: false }),
      await problem(author, { deleted: true }),
      await problem(author, { type: kind === 'puzzle' ? 'memory' : 'puzzle' }),
      await problem(null),
      await problem(await member('private', { visibility: 'private' })),
      await problem(await member('banned', { banned: true })),
      await problem(blocked),
      await problem(blocker),
    ];
    const reported = await problem(author);
    await report(reported, 'open');
    const dismissed = await problem(author);
    await report(dismissed, 'dismissed');

    expect(await listedIds()).toEqual([dismissed, shown]);
    expect((await readOfferedProblem(kind, shown, viewer))?.id).toBe(shown);
    for (const id of [...hidden, reported]) {
      expect(await readOfferedProblem(kind, id, viewer)).toBeNull();
    }
  });

  it.each([
    ['title', client`UPDATE positions SET title = 'Renamed'`],
    ['description', client`UPDATE positions SET description = 'Reworded'`],
  ])('stops sending a checked problem once its %s changed', async (_field, edit) => {
    const id = await problem(author);
    expect(await listedIds()).toEqual([id]);
    await edit;
    expect(await listedIds()).toEqual([]);
  });

  it('stops sending a checked problem once a note on its moves changed', async () => {
    if (kind !== 'puzzle') return;
    const id = await problem(author);
    await client`UPDATE puzzle_solutions SET solution_moves = '[{"san":"Re8+","note":"x"}]'`;
    expect(await readOfferedProblem(kind, id, viewer)).toBeNull();
  });

  it("opens a member's problem to registered members only", async () => {
    const id = await problem(author);

    expect(await readOfferedProblem(kind, id)).toBeNull();
    expect(await readOfferedProblem(kind, id, randomUUID())).toBeNull();
    const suspended = await member('suspended', { banned: true });
    expect(await readOfferedProblem(kind, id, suspended)).toBeNull();
  });

  it("sends the viewer's own problem at once, unchecked until others are shown it", async () => {
    const waiting = await problem(viewer, { checked: false });
    const featured = await problem(viewer, { checked: false, featured: true });

    expect((await list()).problems).toEqual([
      expect.objectContaining({ id: featured, self: true, author: null, checked: true }),
      expect.objectContaining({ id: waiting, self: true, author: null, checked: false }),
    ]);
  });

  it('lists a featured problem whatever its check says, but not for who blocked its author or reported it', async () => {
    const gone = await problem(null, { featured: true, checked: false });
    const blocked = await member('blocked');
    await block(viewer, blocked);
    await problem(blocked, { featured: true });
    await report(await problem(author, { featured: true }), 'open');

    expect((await list()).problems).toEqual([
      expect.objectContaining({ id: gone, author: null, self: false, checked: true }),
    ]);
  });

  it('orders by submission, by likes and by the latest comment', async () => {
    const [oldest, middle, newest] = [
      await problem(author),
      await problem(author),
      await problem(author),
    ];
    await like(middle, viewer);
    await comment(middle, 500);
    await comment(oldest, 501);

    expect(await listedIds('new')).toEqual([newest, middle, oldest]);
    expect(await listedIds('popular')).toEqual([middle, newest, oldest]);
    expect(await listedIds('active')).toEqual([oldest, middle, newest]);
  });

  it('pages without repeating or dropping a problem, even of the same instant', async () => {
    for (let i = 0; i <= MOBILE_PROBLEMS_PER_PAGE; i += 1) await problem(author);
    await client`UPDATE positions SET created_at = ${at(0)}`;

    for (const sort of ['new', 'popular', 'active'] as const) {
      const first = await list(sort);
      const second = await list(sort, 2);
      expect([first.hasMore, second.hasMore]).toEqual([true, false]);
      expect(new Set([...first.problems, ...second.problems].map((row) => row.id)).size).toBe(
        MOBILE_PROBLEMS_PER_PAGE + 1
      );
    }
  });
});
