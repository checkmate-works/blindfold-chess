import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { listMobileChunkEditRequests, resolveMobileChunkEditRequest } from './chunk-edit-requests';
import {
  MOBILE_CHUNKS_PER_PAGE,
  countOwnMobileChunks,
  getMobileChunk,
  latestLikedChunkAt,
  listLikedMobileChunks,
  listMobileChunks,
  listOwnMobileChunks,
  readShownChunk,
  setMobileChunkLike,
} from './chunks';

// Runs only through `pnpm --filter web test:db`, against isolated copies of
// the tables in the local Supabase. The tables are given the text-check
// columns when the local database does not have them yet, so the suite does
// not depend on which migrations were applied there. Which linked games are
// sent is the shared games suite's subject, and what accepting a request
// writes is the web core's; both are stubbed.
const state = vi.hoisted(() => ({
  db: undefined as unknown,
  blockedIds: [] as string[],
  resolved: [] as unknown[],
  toggled: [] as unknown[],
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/moderation/block', () => ({
  getBlockedUserIds: async () => state.blockedIds,
}));
vi.mock('./shared-games', () => ({
  listMobileSharedGamesLinkingChunk: async () => [],
}));
vi.mock('@/lib/chunk-edit-requests/mutations', () => ({
  submitEditRequestForUser: async () => ({ success: true, id: 'new' }),
  resolveEditRequestForUser: async (...args: unknown[]) => {
    state.resolved.push(args);
    return { success: true };
  },
}));
vi.mock('@/lib/db/like-actions', () => ({
  toggleEntityLikeForUser: async (userId: string, target: { id: string }) => {
    state.toggled.push([userId, target.id]);
    return { liked: true, likeCount: 1 };
  },
}));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `mobile_chunks_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const TABLES = [
  'chunks',
  'chunk_edit_requests',
  'chunk_feedback_topics',
  'profiles',
  'content_reports',
  'likes',
  'positions',
  'puzzle_solutions',
  'user_blocks',
  'position_chunks',
  'featured_puzzles',
  'featured_memory_positions',
];
const CHECKED_TABLES = ['chunks', 'chunk_edit_requests', 'positions'];

const viewer = randomUUID();
const author = randomUUID();
const FEN = '8/8/8/8/8/8/8/R3R3 w - - 0 1';
const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute));
const sha = (expression: string) =>
  client.unsafe(`encode(sha256(convert_to(${expression}, 'UTF8')), 'hex')`);

async function profile(
  id: string,
  username: string,
  extra: { visibility?: string; banned?: boolean } = {}
): Promise<void> {
  await client`
    INSERT INTO profiles (id, username, profile_visibility, banned_at)
    VALUES (${id}, ${username}, ${extra.visibility ?? 'public'},
            ${extra.banned ? new Date().toISOString() : null})`;
}

async function member(username: string, extra: Parameters<typeof profile>[2] = {}) {
  const id = randomUUID();
  await profile(id, username, extra);
  return id;
}

let sequence = 0;

/** A chunk by `authorId`; its text passes the check unless `checked` is false. */
async function chunk(
  authorId: string | null,
  extra: {
    checked?: boolean;
    status?: 'draft' | 'published';
    deleted?: boolean;
    annotations?: unknown;
  } = {}
): Promise<{ id: string; slug: string }> {
  sequence += 1;
  const id = randomUUID();
  const slug = `chunk-${sequence}`;
  await client`
    INSERT INTO chunks (id, user_id, title, slug, description, representative_fen, status,
                        annotations, deleted_at, created_at)
    VALUES (${id}, ${authorId}, ${`Chunk ${sequence}`}, ${slug}, 'About it', ${FEN},
            ${extra.status ?? 'published'},
            ${JSON.stringify(extra.annotations ?? { arrows: [], circles: [] })}::jsonb,
            ${extra.deleted ? new Date().toISOString() : null}, ${at(sequence).toISOString()})`;
  if (extra.checked !== false) {
    await client`
      UPDATE chunks SET content_check_verdict = 'passed',
        content_check_hash = ${sha(`title || E'\\n' || coalesce(description, '')`)}
      WHERE id = ${id}`;
  }
  return { id, slug };
}

/** A pending edit request by `proposerId`; its text passes the check unless `checked` is false. */
async function editRequest(
  chunkId: string,
  proposerId: string,
  extra: { checked?: boolean; status?: string } = {}
): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO chunk_edit_requests (id, chunk_id, proposer_id, proposed_title, comment, status)
    VALUES (${id}, ${chunkId}, ${proposerId}, 'A better name', 'Because', ${extra.status ?? 'pending'})`;
  if (extra.checked !== false) {
    await client`
      UPDATE chunk_edit_requests SET content_check_verdict = 'passed',
        content_check_hash = ${sha(
          `coalesce(proposed_title, '') || E'\\n' || coalesce(proposed_description, '') || E'\\n' || coalesce(comment, '')`
        )}
      WHERE id = ${id}`;
  }
  return id;
}

async function report(
  targetType: 'chunk' | 'chunk_edit_request' | 'user',
  targetId: string,
  status: 'open' | 'dismissed' = 'open'
): Promise<void> {
  await client`
    INSERT INTO content_reports (reporter_id, target_type, target_id, reason, content_hash,
                                 status, resolved_at)
    VALUES (${viewer}, ${targetType}, ${targetId}, 'spam', ${randomUUID()}, ${status},
            ${status === 'open' ? null : new Date().toISOString()})`;
}

const like = (chunkId: string, minute: number, by = viewer) => client`
  INSERT INTO likes (user_id, target_type, target_id, created_at)
  VALUES (${by}, 'chunk', ${chunkId}, ${at(minute).toISOString()})`;

async function problem(
  chunkId: string,
  extra: { by?: string; type?: 'puzzle' | 'memory'; featured?: boolean } = {}
): Promise<string> {
  const id = randomUUID();
  const type = extra.type ?? 'puzzle';
  await client`
    INSERT INTO positions (id, user_id, type, fen, title)
    VALUES (${id}, ${extra.by ?? author}, ${type}, ${FEN}, 'Problem')`;
  if (extra.featured !== false) {
    const table = type === 'puzzle' ? 'featured_puzzles' : 'featured_memory_positions';
    await client`INSERT INTO ${client(table)} (position_id) VALUES (${id})`;
  }
  await client`INSERT INTO position_chunks (position_id, chunk_id) VALUES (${id}, ${chunkId})`;
  return id;
}

const listedSlugs = async (filter: 'all' | 'draft' | 'published' = 'all', page = 1) =>
  (await listMobileChunks(viewer, { filter, page })).chunks.map((c) => c.slug);

describe('mobile chunks in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    for (const table of TABLES) {
      await client`CREATE TABLE ${client(table)} (LIKE ${client(`public.${table}`)} INCLUDING ALL)`;
    }
    for (const table of CHECKED_TABLES) {
      await client`
        ALTER TABLE ${client(table)}
          ADD COLUMN IF NOT EXISTS content_check_hash varchar(64),
          ADD COLUMN IF NOT EXISTS content_check_verdict varchar(16),
          ADD COLUMN IF NOT EXISTS content_check_categories text[],
          ADD COLUMN IF NOT EXISTS content_check_failed_at timestamptz`;
    }
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    for (const table of TABLES) await client`TRUNCATE ${client(table)}`;
    state.blockedIds = [];
    state.resolved = [];
    state.toggled = [];
    await profile(viewer, 'viewer');
    await profile(author, 'author');
  });
  afterAll(async () => {
    await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it("sends another member's checked chunk with its author, likes and validated marks", async () => {
    const { id, slug } = await chunk(author, {
      status: 'draft',
      annotations: {
        arrows: [
          { from: 'a1', to: 'a8', color: 'green', note: 'typed by a member' },
          { from: 'z9', to: 'a1', color: 'green' },
        ],
        circles: [{ square: 'e1', color: 'purple' }],
      },
    });
    await like(id, 1);

    expect(await listMobileChunks(viewer, { filter: 'all', page: 1 })).toEqual({
      chunks: [
        {
          id,
          slug,
          title: expect.stringMatching(/^Chunk /),
          description: 'About it',
          representativeFen: FEN,
          annotations: { arrows: [{ from: 'a1', to: 'a8', color: 'green' }], circles: [] },
          status: 'draft',
          createdAt: expect.any(String),
          likeCount: 1,
          liked: true,
          author: { userId: author, username: 'author', displayName: null, avatarUrl: null },
          self: false,
          checked: true,
        },
      ],
      page: 1,
      hasMore: false,
    });
  });

  it('leaves out every chunk of another member that fails a rule', async () => {
    const shown = await chunk(author);
    await chunk(author, { checked: false });
    await chunk(author, { deleted: true });
    await chunk(null);
    await chunk(await member('private', { visibility: 'private' }));
    await chunk(await member('banned', { banned: true }));
    const blocked = await member('blocked');
    await chunk(blocked);
    state.blockedIds = [blocked];
    const reported = await chunk(author);
    await report('chunk', reported.id);
    const dismissed = await chunk(author);
    await report('chunk', dismissed.id, 'dismissed');

    expect(await listedSlugs()).toEqual([dismissed.slug, shown.slug]);
    expect(await readShownChunk(viewer, reported.slug)).toBeUndefined();
    expect(await getMobileChunk(viewer, reported.slug, 'en')).toBeUndefined();
  });

  it('stops sending a checked chunk whose text changed since the check', async () => {
    const { id, slug } = await chunk(author);
    await client`UPDATE chunks SET title = 'Renamed by an accepted request' WHERE id = ${id}`;

    expect(await listedSlugs()).toEqual([]);
    expect(await readShownChunk(viewer, slug)).toBeUndefined();
  });

  it("sends the viewer's own chunk before the check, marked unchecked", async () => {
    const own = await chunk(viewer, { checked: false, status: 'draft' });

    const page = await listMobileChunks(viewer, { filter: 'all', page: 1 });
    expect(page.chunks).toEqual([
      expect.objectContaining({ slug: own.slug, self: true, checked: false, author: null }),
    ]);
    expect((await listOwnMobileChunks(viewer, 1)).chunks.map((c) => c.slug)).toEqual([own.slug]);
    expect(await getMobileChunk(viewer, own.slug, 'en')).toMatchObject({ checked: false });
  });

  it('filters by status and counts the own live chunks of either', async () => {
    const draft = await chunk(author, { status: 'draft' });
    const published = await chunk(author);
    await chunk(viewer, { status: 'draft' });
    await chunk(viewer);
    await chunk(viewer, { deleted: true });

    expect(await listedSlugs('draft')).toContain(draft.slug);
    expect(await listedSlugs('draft')).not.toContain(published.slug);
    expect(await listedSlugs('published')).toContain(published.slug);
    expect(await countOwnMobileChunks(viewer)).toBe(2);
  });

  it('pages without repeating or dropping a chunk', async () => {
    for (let i = 0; i <= MOBILE_CHUNKS_PER_PAGE; i += 1) await chunk(author);

    const first = await listMobileChunks(viewer, { filter: 'all', page: 1 });
    const second = await listMobileChunks(viewer, { filter: 'all', page: 2 });

    expect([first.hasMore, second.hasMore]).toEqual([true, false]);
    expect(new Set([...first.chunks, ...second.chunks].map((c) => c.id)).size).toBe(
      MOBILE_CHUNKS_PER_PAGE + 1
    );
  });

  it('lists the liked chunks the viewer may still be shown, the latest like first', async () => {
    const [first, second, hidden, notMine] = [
      await chunk(author),
      await chunk(author),
      await chunk(author, { checked: false }),
      await chunk(author),
    ];
    await like(first.id, 2);
    await like(second.id, 1);
    await like(hidden.id, 9);
    await like(notMine.id, 8, author);

    expect((await listLikedMobileChunks(viewer, 1)).chunks.map((c) => c.slug)).toEqual([
      first.slug,
      second.slug,
    ]);
    expect(await latestLikedChunkAt(viewer)).toEqual(at(2));
  });

  it('likes only a chunk it shows, and changes nothing when the like is already there', async () => {
    const shown = await chunk(author);
    const hidden = await chunk(author, { checked: false });

    expect(await setMobileChunkLike(viewer, hidden.slug, true)).toEqual({ error: 'notFound' });
    expect(await setMobileChunkLike(viewer, shown.slug, false)).toEqual({
      liked: false,
      likeCount: 0,
    });
    expect(state.toggled).toEqual([]);

    await setMobileChunkLike(viewer, shown.slug, true);
    expect(state.toggled).toEqual([[viewer, shown.id]]);
  });

  it("lists on a chunk's page only the problems the app offers the viewer", async () => {
    const { id, slug } = await chunk(author, { status: 'draft' });
    await client`INSERT INTO chunk_feedback_topics (chunk_id, topic) VALUES (${id}, 'title')`;
    const featured = await problem(id);
    const memory = await problem(id, { type: 'memory' });
    await problem(id, { featured: false });
    const own = await problem(id, { by: viewer, featured: false });

    const page = await getMobileChunk(viewer, slug, 'en');

    expect(page?.feedbackTopics).toEqual(['title']);
    expect(page?.problems.map((p) => [p.id, p.kind]).toSorted()).toEqual(
      [
        [featured, 'puzzle'],
        [memory, 'memoryPosition'],
        [own, 'puzzle'],
      ].toSorted()
    );
  });

  describe('edit requests', () => {
    it("lists to the chunk's author only the requests that pass every rule", async () => {
      const own = await chunk(viewer, { status: 'draft' });
      const bob = await member('bob');
      const fine = await editRequest(own.id, bob);
      await editRequest(own.id, await member('unchecked'), { checked: false });
      await editRequest(own.id, await member('resolved'), { status: 'rejected' });
      await editRequest(own.id, await member('banned', { banned: true }));
      const blocked = await member('blocked');
      await editRequest(own.id, blocked);
      state.blockedIds = [blocked];
      await editRequest(own.id, await member('removed'), { status: 'removed' });
      const reportedRequest = await editRequest(own.id, await member('rude'));
      await report('chunk_edit_request', reportedRequest);
      const reportedMember = await member('reported');
      const fromReported = await editRequest(own.id, reportedMember);
      await report('user', reportedMember);

      const shown = await readShownChunk(viewer, own.slug);
      if (!shown) throw new Error('the own chunk is shown');

      expect(await listMobileChunkEditRequests(viewer, shown)).toEqual({
        owner: true,
        requests: [
          {
            id: fine,
            proposedTitle: 'A better name',
            proposedDescription: null,
            comment: 'Because',
            createdAt: expect.any(String),
            proposer: { userId: bob, username: 'bob', displayName: null, avatarUrl: null },
            self: false,
            checked: true,
          },
        ],
      });
      expect(await getMobileChunk(viewer, own.slug, 'en')).toMatchObject({
        pendingEditRequestCount: 1,
      });

      expect(await resolveMobileChunkEditRequest(viewer, shown, fromReported, 'accept')).toEqual({
        error: 'notFound',
        status: 404,
      });
      expect(await resolveMobileChunkEditRequest(viewer, shown, reportedRequest, 'accept')).toEqual(
        { error: 'notFound', status: 404 }
      );
      expect(state.resolved).toEqual([]);
      await resolveMobileChunkEditRequest(viewer, shown, fine, 'accept');
      expect(state.resolved).toEqual([[viewer, { requestId: fine, action: 'accept' }]]);
    });

    it("sends anyone else only their own request, unchecked or not, and nobody else's", async () => {
      const theirs = await chunk(author, { status: 'draft' });
      const mine = await editRequest(theirs.id, viewer, { checked: false });
      const someoneElses = await editRequest(theirs.id, await member('carol'));

      const shown = await readShownChunk(viewer, theirs.slug);
      if (!shown) throw new Error('the chunk is shown');

      expect(await listMobileChunkEditRequests(viewer, shown)).toEqual({
        owner: false,
        requests: [
          expect.objectContaining({ id: mine, self: true, checked: false, proposer: null }),
        ],
      });
      expect(await getMobileChunk(viewer, theirs.slug, 'en')).toMatchObject({
        pendingEditRequestCount: 1,
      });
      expect(await resolveMobileChunkEditRequest(viewer, shown, someoneElses, 'reject')).toEqual({
        error: 'notFound',
        status: 404,
      });
    });

    it("cannot reach another chunk's request through this chunk's address", async () => {
      const one = await chunk(viewer, { status: 'draft' });
      const other = await chunk(viewer, { status: 'draft' });
      const onOther = await editRequest(other.id, await member('dave'));

      const shown = await readShownChunk(viewer, one.slug);
      if (!shown) throw new Error('the own chunk is shown');

      expect(await resolveMobileChunkEditRequest(viewer, shown, onOther, 'accept')).toMatchObject({
        error: 'notFound',
      });
    });
  });
});
