import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { addTextCheckColumns } from '@/lib/db/__test-support__/text-check-columns';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import {
  countShownPositionEditRequests,
  listMobilePositionEditRequests,
  readShownProblem,
  resolveMobilePositionEditRequest,
} from './position-edit-requests';

// Runs only through `pnpm --filter web test:db`, against isolated copies of
// the tables in the local Supabase. What submitting and accepting write is
// the web core's and is stubbed; the glossary is two fixed themes.
const THEME_FORK = randomUUID();
const THEME_PIN = randomUUID();
const state = vi.hoisted(() => ({
  db: undefined as unknown,
  blockedIds: [] as string[],
  resolved: [] as unknown[],
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/moderation/block', () => ({
  getBlockedUserIds: async () => state.blockedIds,
}));
vi.mock('@/lib/position-edit-requests/mutations', () => ({
  submitPositionEditRequestForUser: async () => ({ success: true, id: 'new' }),
  resolvePositionEditRequestForUser: async (...args: unknown[]) => {
    state.resolved.push(args);
    return { success: true };
  },
}));
vi.mock('@/lib/themes/queries', () => ({
  getAllAvailableThemes: async () =>
    [
      [THEME_FORK, 'fork'],
      [THEME_PIN, 'pin'],
    ].map(([id, slug]) => ({
      id,
      slug,
      label: slug,
      category: 'tactics',
      definition: null,
      previewFen: null,
      reading: null,
      positions: [],
    })),
}));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `mobile_position_edit_requests_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const TABLES = [
  'positions',
  'position_edit_requests',
  'position_themes',
  'position_chunks',
  'position_content_revisions',
  'puzzle_solutions',
  'chunks',
  'profiles',
  'content_reports',
  'likes',
  'user_blocks',
  'featured_puzzles',
  'featured_memory_positions',
];

const viewer = randomUUID();
const author = randomUUID();
const FEN = '8/8/8/8/8/8/8/R3R3 w - - 0 1';
const THEME = (id: string, slug: string) => ({
  id,
  slug,
  label: slug,
  category: 'tactics',
  definition: null,
});

async function member(username: string, extra: { banned?: boolean } = {}): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO profiles (id, username, banned_at)
    VALUES (${id}, ${username}, ${extra.banned ? new Date().toISOString() : null})`;
  return id;
}

async function problem(
  by: string,
  extra: { featured?: boolean; type?: 'puzzle' | 'memory' } = {}
): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO positions (id, user_id, type, fen, title)
    VALUES (${id}, ${by}, ${extra.type ?? 'puzzle'}, ${FEN}, 'Problem')`;
  if (extra.featured) await client`INSERT INTO featured_puzzles (position_id) VALUES (${id})`;
  return id;
}

let sequence = 0;

/** A published chunk by `by`; other members are shown it unless `checked` is false. */
async function chunk(by: string, extra: { checked?: boolean } = {}): Promise<string> {
  sequence += 1;
  const id = randomUUID();
  await client`
    INSERT INTO chunks (id, user_id, title, slug, representative_fen, status)
    VALUES (${id}, ${by}, ${`Chunk ${sequence}`}, ${`chunk-${sequence}`}, ${FEN}, 'published')`;
  if (extra.checked !== false) {
    await client`
      UPDATE chunks SET content_check_verdict = 'passed',
        content_check_hash = encode(sha256(convert_to(title || E'\\n' || coalesce(description, ''), 'UTF8')), 'hex')
      WHERE id = ${id}`;
  }
  return id;
}

/** A pending suggestion with a reason that passed the check, unless `extra` says otherwise. */
async function editRequest(
  positionId: string,
  proposerId: string,
  extra: {
    themeIds?: string[];
    chunkIds?: string[];
    comment?: string | null;
    checked?: boolean;
    status?: string;
  } = {}
): Promise<string> {
  const id = randomUUID();
  const comment = extra.comment === undefined ? 'Because' : extra.comment;
  await client`
    INSERT INTO position_edit_requests (id, position_id, proposer_id, proposed_theme_ids,
                                        proposed_chunk_ids, comment, status)
    VALUES (${id}, ${positionId}, ${proposerId},
            ${JSON.stringify(extra.themeIds ?? [THEME_FORK])}::text::jsonb,
            ${JSON.stringify(extra.chunkIds ?? [])}::text::jsonb, ${comment},
            ${extra.status ?? 'pending'})`;
  if (extra.checked !== false && comment !== null) {
    await client`
      UPDATE position_edit_requests SET content_check_verdict = 'passed',
        content_check_hash = encode(sha256(convert_to(comment, 'UTF8')), 'hex')
      WHERE id = ${id}`;
  }
  return id;
}

async function report(targetType: 'position_edit_request' | 'user', targetId: string) {
  await client`
    INSERT INTO content_reports (reporter_id, target_type, target_id, reason, content_hash, status)
    VALUES (${viewer}, ${targetType}, ${targetId}, 'spam', ${randomUUID()}, 'open')`;
}

async function shownProblem(id: string) {
  const shown = await readShownProblem(viewer, 'puzzle', id);
  if (!shown) throw new Error('the problem is offered to the viewer');
  return shown;
}

describe('mobile problem edit requests in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    for (const table of TABLES) {
      await client`CREATE TABLE ${client(table)} (LIKE ${client(`public.${table}`)} INCLUDING ALL)`;
    }
    await addTextCheckColumns(client, ['positions', 'position_edit_requests', 'chunks']);
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    for (const table of TABLES) await client`TRUNCATE ${client(table)}`;
    state.blockedIds = [];
    state.resolved = [];
    await client`INSERT INTO profiles (id, username) VALUES (${viewer}, 'viewer'), (${author}, 'author')`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it("lists to the problem's author only the suggestions that pass every rule, and lets them act on those alone", async () => {
    const own = await problem(viewer);
    const bob = await member('bob');
    const fine = await editRequest(own, bob);
    const tagsOnly = await editRequest(own, await member('quiet'), { comment: null });
    await editRequest(own, await member('unchecked'), { checked: false });
    await editRequest(own, await member('resolved'), { status: 'rejected' });
    await editRequest(own, await member('removed'), { status: 'removed' });
    await editRequest(own, await member('banned', { banned: true }));
    const blocked = await member('blocked');
    await editRequest(own, blocked);
    state.blockedIds = [blocked];
    const reportedRequest = await editRequest(own, await member('rude'));
    await report('position_edit_request', reportedRequest);
    const reportedMember = await member('reported');
    const fromReported = await editRequest(own, reportedMember);
    await report('user', reportedMember);

    const shown = await shownProblem(own);
    const listed = await listMobilePositionEditRequests(viewer, shown, 'en');

    expect(listed.owner).toBe(true);
    expect(listed.requests.map((request) => request.id).toSorted()).toEqual(
      [fine, tagsOnly].toSorted()
    );
    expect(listed.requests.find((request) => request.id === fine)).toEqual({
      id: fine,
      themes: [THEME(THEME_FORK, 'fork')],
      chunks: [],
      hiddenTagCount: 0,
      comment: 'Because',
      createdAt: expect.any(String),
      proposer: { userId: bob, username: 'bob', displayName: null, avatarUrl: null },
      self: false,
      checked: true,
    });
    expect(await countShownPositionEditRequests(viewer, shown)).toBe(2);

    for (const hidden of [fromReported, reportedRequest]) {
      expect(await resolveMobilePositionEditRequest(viewer, shown, hidden, 'accept')).toEqual({
        error: 'notFound',
        status: 404,
      });
    }
    expect(state.resolved).toEqual([]);
    await resolveMobilePositionEditRequest(viewer, shown, fine, 'accept');
    expect(state.resolved).toEqual([[viewer, { requestId: fine, action: 'accept' }]]);
  });

  it('names only the tags that would be added, and counts the ones it may not name', async () => {
    const own = await problem(viewer);
    const linkedChunk = await chunk(author);
    const newChunk = await chunk(author);
    const uncheckedChunk = await chunk(author, { checked: false });
    await client`INSERT INTO position_themes (position_id, term_id) VALUES (${own}, ${THEME_PIN})`;
    await client`INSERT INTO position_chunks (position_id, chunk_id) VALUES (${own}, ${linkedChunk})`;
    const goneTheme = randomUUID();
    await editRequest(own, await member('bob'), {
      themeIds: [THEME_PIN, THEME_FORK, goneTheme],
      chunkIds: [linkedChunk, newChunk, uncheckedChunk],
    });

    const listed = await listMobilePositionEditRequests(viewer, await shownProblem(own), 'en');

    expect(listed.currentThemes).toEqual([THEME(THEME_PIN, 'pin')]);
    expect(listed.currentChunks.map((c) => c.id)).toEqual([linkedChunk]);
    expect(listed.requests).toHaveLength(1);
    expect(listed.requests[0]).toMatchObject({
      themes: [THEME(THEME_FORK, 'fork')],
      hiddenTagCount: 2,
    });
    expect(listed.requests[0]?.chunks.map((c) => c.id)).toEqual([newChunk]);
  });

  it("sends anyone else only their own suggestion, checked or not, and nobody else's", async () => {
    const theirs = await problem(author, { featured: true });
    const mine = await editRequest(theirs, viewer, { checked: false });
    const someoneElses = await editRequest(theirs, await member('carol'));

    const shown = await shownProblem(theirs);

    expect(await listMobilePositionEditRequests(viewer, shown, 'en')).toMatchObject({
      owner: false,
      requests: [{ id: mine, self: true, checked: false, proposer: null }],
    });
    expect(await countShownPositionEditRequests(viewer, shown)).toBe(1);
    expect(await resolveMobilePositionEditRequest(viewer, shown, someoneElses, 'reject')).toEqual({
      error: 'notFound',
      status: 404,
    });
    await resolveMobilePositionEditRequest(viewer, shown, mine, 'withdraw');
    expect(state.resolved).toEqual([[viewer, { requestId: mine, action: 'withdraw' }]]);
  });

  it("cannot reach another problem's suggestion through this problem's address", async () => {
    const one = await problem(viewer);
    const other = await problem(viewer);
    const onOther = await editRequest(other, await member('dave'));

    expect(
      await resolveMobilePositionEditRequest(viewer, await shownProblem(one), onOther, 'accept')
    ).toMatchObject({ error: 'notFound' });
  });

  it('has no suggestions for a problem the app does not offer the viewer, or of the other kind', async () => {
    // Another member's, not featured, and its text never passed the check.
    const unchecked = await problem(author);
    const own = await problem(viewer);

    expect(await readShownProblem(viewer, 'puzzle', unchecked)).toBeNull();
    expect(await readShownProblem(viewer, 'memory', own)).toBeNull();
    expect(await readShownProblem(viewer, 'puzzle', 'not-an-id')).toBeNull();
  });
});
