import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { listEditRequestsForChunk } from '@/lib/chunk-edit-requests/queries';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { removeChunkEditRequestAdmin } from './removeChunkEditRequestAdmin';

// Runs only through `pnpm --filter web test:db`, against isolated copies of
// the tables in the local Supabase.
const state = vi.hoisted(() => ({ db: undefined as unknown, requireAdmin: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../../_lib/auth', () => ({ requireAdmin: state.requireAdmin }));
vi.mock('@/lib/security/client-ip', () => ({ getClientIp: async () => null }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  ...(await vi.importActual('@/lib/db/profile-select')),
  get db() {
    return state.db;
  },
}));

const schemaName = `remove_edit_request_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const ADMIN_ID = randomUUID();
const PROPOSER_ID = randomUUID();
const CHUNK_ID = randomUUID();

async function editRequest(status: string, resolvedAt: string | null = null): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO chunk_edit_requests (id, chunk_id, proposer_id, proposed_title, comment, status,
                                     resolved_at)
    VALUES (${id}, ${CHUNK_ID}, ${PROPOSER_ID}, 'rude title', 'rude reason', ${status},
            ${resolvedAt})`;
  return id;
}

const listedIds = async () =>
  (await listEditRequestsForChunk(CHUNK_ID)).map((row) => row.request.id).sort();

beforeAll(async () => {
  await client.unsafe(`CREATE SCHEMA ${schemaName}`);
  for (const table of ['chunk_edit_requests', 'moderation_actions', 'profiles']) {
    await client.unsafe(`CREATE TABLE ${table} (LIKE public.${table} INCLUDING ALL)`);
  }
  state.db = drizzle(client);
});

afterAll(async () => {
  await client.unsafe(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
  await client.end();
});

beforeEach(async () => {
  await client`TRUNCATE chunk_edit_requests, moderation_actions`;
  state.requireAdmin.mockReset().mockResolvedValue({ userId: ADMIN_ID });
});

describe('removeChunkEditRequestAdmin', () => {
  it('takes one request off the list, keeps its row, and logs its text and the status it had', async () => {
    const rude = await editRequest('pending');
    const other = await editRequest('withdrawn');
    expect(await listedIds()).toEqual([rude, other].sort());

    expect(await removeChunkEditRequestAdmin(rude, '  Harassment  ')).toEqual({ success: true });

    expect(await listedIds()).toEqual([other]);
    const [row] = await client`SELECT * FROM chunk_edit_requests WHERE id = ${rude}`;
    expect(row).toMatchObject({ status: 'removed', proposed_title: 'rude title' });
    expect(row?.resolved_at).not.toBeNull();
    expect(await client`SELECT * FROM moderation_actions`).toMatchObject([
      {
        actor_id: ADMIN_ID,
        action: 'remove_chunk_edit_request',
        target_type: 'chunk_edit_request',
        target_id: rude,
        reason: 'Harassment',
        metadata: {
          chunkId: CHUNK_ID,
          proposerId: PROPOSER_ID,
          proposedTitle: 'rude title',
          proposedDescription: null,
          comment: 'rude reason',
          status: 'pending',
        },
      },
    ]);
  });

  it('removes a resolved request too, keeping when it was resolved', async () => {
    const id = await editRequest('accepted', '2026-01-02T03:04:05Z');

    expect(await removeChunkEditRequestAdmin(id, 'Spam')).toEqual({ success: true });

    const [row] = await client`SELECT status, resolved_at FROM chunk_edit_requests`;
    expect(row?.status).toBe('removed');
    expect(new Date(row?.resolved_at).toISOString()).toBe('2026-01-02T03:04:05.000Z');
  });

  it('answers removalFailed for a missing or already-removed request, logging nothing more', async () => {
    const id = await editRequest('pending');
    await removeChunkEditRequestAdmin(id, 'Spam');

    expect(await removeChunkEditRequestAdmin(id, 'Spam')).toEqual({ error: 'removalFailed' });
    expect(await removeChunkEditRequestAdmin(randomUUID(), 'Spam')).toEqual({
      error: 'removalFailed',
    });
    expect(await client`SELECT id FROM moderation_actions`).toHaveLength(1);
  });

  it('changes nothing without a reason or for a non-admin', async () => {
    const id = await editRequest('pending');

    expect(await removeChunkEditRequestAdmin(id, ' ')).toEqual({ error: 'reasonRequired' });
    state.requireAdmin.mockResolvedValue({ error: 'unauthorized' });
    expect(await removeChunkEditRequestAdmin(id, 'Spam')).toEqual({ error: 'unauthorized' });
    expect(await listedIds()).toEqual([id]);
  });
});
