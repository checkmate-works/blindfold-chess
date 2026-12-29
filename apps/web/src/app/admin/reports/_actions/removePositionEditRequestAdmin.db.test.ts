import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { addTextCheckColumns } from '@/lib/db/__test-support__/text-check-columns';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';
import { listEditRequestsForPosition } from '@/lib/position-edit-requests/queries';

import { removePositionEditRequestAdmin } from './removePositionEditRequestAdmin';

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

const schemaName = `remove_position_edit_request_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const ADMIN_ID = randomUUID();
const POSITION_ID = randomUUID();
const THEME_ID = randomUUID();

/** One request per proposer: a position holds one pending request of a member. */
async function editRequest(status: string, resolvedAt: string | null = null) {
  const id = randomUUID();
  const proposerId = randomUUID();
  await client`
    INSERT INTO position_edit_requests (id, position_id, proposer_id, proposed_theme_ids,
                                        proposed_chunk_ids, comment, status, resolved_at)
    VALUES (${id}, ${POSITION_ID}, ${proposerId}, ${JSON.stringify([THEME_ID])}::text::jsonb, '[]'::jsonb,
            'rude reason', ${status}, ${resolvedAt})`;
  return { id, proposerId };
}

const listedIds = async () =>
  (await listEditRequestsForPosition(POSITION_ID)).map((row) => row.request.id).sort();

beforeAll(async () => {
  await client.unsafe(`CREATE SCHEMA ${schemaName}`);
  for (const table of ['position_edit_requests', 'moderation_actions', 'profiles']) {
    await client.unsafe(`CREATE TABLE ${table} (LIKE public.${table} INCLUDING ALL)`);
  }
  await addTextCheckColumns(client, ['position_edit_requests']);
  state.db = drizzle(client);
});

afterAll(async () => {
  await client.unsafe(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
  await client.end();
});

beforeEach(async () => {
  await client`TRUNCATE position_edit_requests, moderation_actions`;
  state.requireAdmin.mockReset().mockResolvedValue({ userId: ADMIN_ID });
});

describe('removePositionEditRequestAdmin', () => {
  it('takes one request off the list, keeps its row, and logs its comment, tags and the status it had', async () => {
    const rude = await editRequest('pending');
    const other = await editRequest('withdrawn');
    expect(await listedIds()).toEqual([rude.id, other.id].sort());

    expect(await removePositionEditRequestAdmin(rude.id, '  Harassment  ')).toEqual({
      success: true,
    });

    expect(await listedIds()).toEqual([other.id]);
    const [row] = await client`SELECT * FROM position_edit_requests WHERE id = ${rude.id}`;
    expect(row).toMatchObject({ status: 'removed', comment: 'rude reason' });
    expect(row?.resolved_at).not.toBeNull();
    expect(await client`SELECT * FROM moderation_actions`).toMatchObject([
      {
        actor_id: ADMIN_ID,
        action: 'remove_position_edit_request',
        target_type: 'position_edit_request',
        target_id: rude.id,
        reason: 'Harassment',
        metadata: {
          positionId: POSITION_ID,
          proposerId: rude.proposerId,
          proposedThemeIds: [THEME_ID],
          proposedChunkIds: [],
          comment: 'rude reason',
          status: 'pending',
        },
      },
    ]);
  });

  it('removes a resolved request too, keeping when it was resolved', async () => {
    const { id } = await editRequest('accepted', '2026-01-02T03:04:05Z');

    expect(await removePositionEditRequestAdmin(id, 'Spam')).toEqual({ success: true });

    const [row] = await client`SELECT status, resolved_at FROM position_edit_requests`;
    expect(row?.status).toBe('removed');
    expect(new Date(row?.resolved_at).toISOString()).toBe('2026-01-02T03:04:05.000Z');
  });

  it('answers removalFailed for a missing or already-removed request, logging nothing more', async () => {
    const { id } = await editRequest('pending');
    await removePositionEditRequestAdmin(id, 'Spam');

    expect(await removePositionEditRequestAdmin(id, 'Spam')).toEqual({ error: 'removalFailed' });
    expect(await removePositionEditRequestAdmin(randomUUID(), 'Spam')).toEqual({
      error: 'removalFailed',
    });
    expect(await client`SELECT id FROM moderation_actions`).toHaveLength(1);
  });

  it('changes nothing without a reason or for a non-admin', async () => {
    const { id } = await editRequest('pending');

    expect(await removePositionEditRequestAdmin(id, ' ')).toEqual({ error: 'reasonRequired' });
    state.requireAdmin.mockResolvedValue({ error: 'unauthorized' });
    expect(await removePositionEditRequestAdmin(id, 'Spam')).toEqual({ error: 'unauthorized' });
    expect(await listedIds()).toEqual([id]);
  });
});
