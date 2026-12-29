import { deleteChunk } from '@/app/admin/chunks/_actions/deleteChunk';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';
import { retireOwnedLeftovers } from '@/lib/users/delete-account';

// Runs only through `pnpm --filter web test:db`, against isolated copies of
// the tables in the local Supabase.
//
// A chunk's edit requests are reviewed on a page that is gone once the chunk
// is deleted, so whoever deletes the chunk has to resolve the pending ones.
// The author's own delete is covered in `user-chunk-mutations.test.ts`; these
// are the two deletes the author does not make.
const state = vi.hoisted(() => ({ db: undefined as unknown, requireAdmin: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/app/admin/_lib/auth', () => ({ requireAdmin: state.requireAdmin }));
vi.mock('@/lib/security/client-ip', () => ({ getClientIp: async () => null }));
vi.mock('@/lib/apple/refresh-tokens', () => ({ revokeAppleTokens: async () => undefined }));
vi.mock('@/lib/billing/cancel-subscriptions', () => ({ cancelAllActiveSubscriptions: vi.fn() }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `deleted_chunk_requests_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const TABLES = [
  'chunks',
  'chunk_edit_requests',
  'moderation_actions',
  // What the account's other leftovers are deleted from.
  'likes',
  'topic_posts',
  'positions',
  'repertoires',
  'games',
  'game_comments',
  'feed_items',
];

const ADMIN_ID = randomUUID();
const AUTHOR_ID = randomUUID();

async function chunk(status: 'draft' | 'published', authorId = AUTHOR_ID): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO chunks (id, user_id, slug, title, representative_fen, status)
    VALUES (${id}, ${authorId}, ${id}, 'Fianchetto', '8/8/8/8/8/8/8/8 w - - 0 1', ${status})`;
  return id;
}

async function editRequest(chunkId: string, status = 'pending'): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO chunk_edit_requests (id, chunk_id, proposer_id, proposed_title, status)
    VALUES (${id}, ${chunkId}, ${randomUUID()}, 'A better title', ${status})`;
  return id;
}

async function requestOf(id: string) {
  const [row] = await client`
    SELECT status, resolver_id, resolved_at FROM chunk_edit_requests WHERE id = ${id}`;
  return row;
}

async function deletedAtOf(chunkId: string): Promise<Date | null> {
  const [row] = await client`SELECT deleted_at FROM chunks WHERE id = ${chunkId}`;
  return row?.deleted_at ? new Date(row.deleted_at) : null;
}

beforeAll(async () => {
  await client.unsafe(`CREATE SCHEMA ${schemaName}`);
  for (const table of TABLES) {
    await client.unsafe(`CREATE TABLE ${table} (LIKE public.${table} INCLUDING ALL)`);
  }
  state.db = drizzle(client);
});

afterAll(async () => {
  await client.unsafe(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
  await client.end();
});

beforeEach(async () => {
  await client.unsafe(`TRUNCATE ${TABLES.join(', ')}`);
  state.requireAdmin.mockReset().mockResolvedValue({ userId: ADMIN_ID });
});

describe('the pending edit requests of a chunk', () => {
  it('are rejected in the name of the admin who deletes the chunk', async () => {
    const id = await chunk('draft');
    const pending = await editRequest(id);
    const withdrawn = await editRequest(id, 'withdrawn');
    const elsewhere = await editRequest(await chunk('draft'));

    expect(await deleteChunk(id)).toEqual({ success: true });

    const deletedAt = await deletedAtOf(id);
    expect(deletedAt).not.toBeNull();
    const resolved = await requestOf(pending);
    expect(resolved).toMatchObject({ status: 'rejected', resolver_id: ADMIN_ID });
    expect(new Date(resolved?.resolved_at)).toEqual(deletedAt);
    expect(await requestOf(withdrawn)).toMatchObject({ status: 'withdrawn', resolver_id: null });
    expect(await requestOf(elsewhere)).toMatchObject({ status: 'pending' });
  });

  it("are rejected for every draft retired with its author's account", async () => {
    const first = await chunk('draft');
    const second = await chunk('draft');
    const requests = [await editRequest(first), await editRequest(second)];
    const published = await chunk('published');
    const someoneElses = await chunk('draft', randomUUID());
    const kept = [await editRequest(published), await editRequest(someoneElses)];

    await retireOwnedLeftovers(AUTHOR_ID);

    expect(await deletedAtOf(first)).not.toBeNull();
    expect(await deletedAtOf(second)).not.toBeNull();
    for (const id of requests) {
      expect(await requestOf(id)).toMatchObject({ status: 'rejected', resolver_id: AUTHOR_ID });
    }
    expect(await deletedAtOf(published)).toBeNull();
    expect(await deletedAtOf(someoneElses)).toBeNull();
    for (const id of kept) expect(await requestOf(id)).toMatchObject({ status: 'pending' });
  });

  it('does nothing for an account without drafts', async () => {
    const request = await editRequest(await chunk('published'));

    await retireOwnedLeftovers(AUTHOR_ID);

    expect(await requestOf(request)).toMatchObject({ status: 'pending' });
  });
});
