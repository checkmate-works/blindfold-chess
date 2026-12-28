import {
  POSITION_DRAFTS_MAX_PER_USER,
  emptyPositionDraftPayload,
} from '@blindfold-chess/features/position-draft';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import {
  createPositionDraftForUser,
  deletePositionDraftForUser,
  savePositionDraftForUser,
} from './store';

// Runs only through `pnpm --filter web test:db`, against an isolated copy of
// the table in the local Supabase.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth', () => ({ userHasProfile: async () => true }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));

const schemaName = `position_drafts_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const me = randomUUID();
const create = (id: string | undefined, title: string, userId = me) =>
  createPositionDraftForUser(userId, {
    id,
    kind: 'puzzle',
    payload: { ...emptyPositionDraftPayload(), title },
  });
const stored = async () =>
  (await client`SELECT id, payload->>'title' AS title FROM position_drafts`).map((row) => ({
    id: row.id,
    title: row.title,
  }));

describe('position drafts in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE position_drafts (LIKE public.position_drafts INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    await client`TRUNCATE position_drafts`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA IF EXISTS ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('makes one row of a create that is sent again, and leaves its content alone', async () => {
    const id = randomUUID();
    expect(await create(id, 'A')).toMatchObject({ ok: true, draft: { id, revision: 1 } });
    expect(await create(id, 'B')).toEqual({ ok: false, error: 'draftExists' });
    expect(await stored()).toEqual([{ id, title: 'A' }]);
  });

  it('makes one row of two creates that arrive together', async () => {
    const id = randomUUID();
    const results = await Promise.all([create(id, 'A'), create(id, 'A')]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, error: 'draftExists' });
    expect(await stored()).toHaveLength(1);
  });

  it('recognises its own draft at the cap, which it may have filled itself', async () => {
    const id = randomUUID();
    for (let i = 1; i < POSITION_DRAFTS_MAX_PER_USER; i++) await create(undefined, `${i}`);
    expect(await create(id, 'last')).toMatchObject({ ok: true });
    expect(await create(id, 'last')).toEqual({ ok: false, error: 'draftExists' });
    expect(await create(randomUUID(), 'more')).toEqual({ ok: false, error: 'draftLimitReached' });
  });

  it("neither touches nor names another member's draft of the same id", async () => {
    const id = randomUUID();
    await create(id, 'Theirs', randomUUID());
    expect(await create(id, 'Mine')).toEqual({ ok: false, error: 'draftLimitReached' });
    expect(await stored()).toEqual([{ id, title: 'Theirs' }]);
  });

  it('deletes a draft at the revision named, and leaves one saved since alone', async () => {
    const untouched = randomUUID();
    const editedOn = randomUUID();
    await create(untouched, 'Untouched');
    await create(editedOn, 'First');
    await savePositionDraftForUser(me, editedOn, {
      baseRevision: 1,
      payload: { ...emptyPositionDraftPayload(), title: 'Edited on' },
    });

    expect(await deletePositionDraftForUser(me, untouched, 1)).toEqual({ ok: true });
    expect(await deletePositionDraftForUser(me, editedOn, 1)).toEqual({
      ok: false,
      error: 'notFound',
    });
    expect(await stored()).toEqual([{ id: editedOn, title: 'Edited on' }]);
  });
});
