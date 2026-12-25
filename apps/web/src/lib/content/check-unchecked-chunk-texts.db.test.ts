import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import { chunkTextPassedSql, chunks } from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import {
  checkChunkTextOfEditRequestNow,
  checkUncheckedChunkTexts,
} from './check-unchecked-chunk-texts';

// Runs only through `pnpm --filter web test:db`, against the local Supabase,
// in a schema of its own whose tables copy the real ones (columns, defaults
// and CHECK constraints): the run's queue then holds only the rows this file
// writes, and the shared `public` tables are never touched.
const state = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  get db() {
    return state.db;
  },
}));
vi.mock('@/lib/content/text-check', () => ({
  checkText: vi.fn(),
  checkLongText: vi.fn(),
  TextCheckBudgetExhaustedError: class TextCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@sentry/nextjs');
vi.mock('@/lib/sentry/capture-error');

const check = vi.mocked(checkText);

const schemaName = `chunk_text_check_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

/** A fixed write time, to see that recording a verdict does not move `updated_at`. */
const WRITTEN_AT = '2030-01-01T00:00:00.000Z';

async function insertChunk(
  title: string,
  description: string | null,
  createdAt: string,
  fields: { userId?: string | null; status?: 'draft' | 'published' } = {}
): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO chunks (id, user_id, title, slug, description, representative_fen, status,
                        created_at, updated_at)
    VALUES (${id}, ${fields.userId === undefined ? randomUUID() : fields.userId}, ${title},
            ${`chunk-${id}`}, ${description}, '8/8/8/8/8/8/8/8 w - - 0 1',
            ${fields.status ?? 'draft'}, ${createdAt}, ${WRITTEN_AT})
  `;
  return id;
}

async function readChunk(id: string) {
  const [row] = await client`
    SELECT content_check_hash, content_check_verdict, content_check_categories,
           content_check_failed_at, deleted_at, updated_at = ${WRITTEN_AT}::timestamptz AS updated_at_unmoved,
           encode(sha256(convert_to(title || E'\\n' || coalesce(description, ''), 'UTF8')), 'hex')
             AS current_hash
    FROM chunks WHERE id = ${id}
  `;
  return row!;
}

async function passed(id: string): Promise<boolean | null> {
  const db = state.db as ReturnType<typeof drizzle>;
  const [row] = await db
    .select({ passed: chunkTextPassedSql() })
    .from(chunks)
    .where(eq(chunks.id, id));
  return row!.passed;
}

describe('chunk text check in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE chunks (LIKE public.chunks INCLUDING ALL)`;
    await client`CREATE TABLE chunk_edit_requests (LIKE public.chunk_edit_requests INCLUDING ALL)`;
    await client`CREATE TABLE admin_notifications (LIKE public.admin_notifications INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    check.mockReset();
    await client`TRUNCATE chunks, chunk_edit_requests, admin_notifications`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('takes live chunks with an author oldest first, drafts and published alike, and records the hash of the text it judged without moving updated_at', async () => {
    const newer = await insertChunk('newer chunk', null, '2030-01-01T00:00:02Z');
    const older = await insertChunk('older chunk', '日本語の説明', '2030-01-01T00:00:01Z', {
      status: 'published',
    });
    const authorGone = await insertChunk('no account', null, '2030-01-01T00:00:00Z', {
      userId: null,
    });
    const deleted = await insertChunk('deleted chunk', null, '2030-01-01T00:00:00Z');
    await client`UPDATE chunks SET deleted_at = now() WHERE id = ${deleted}`;
    check.mockImplementation(async (text) =>
      text === 'newer chunk\n'
        ? { verdict: 'flagged', categories: ['INSULTS'] }
        : { verdict: 'passed' }
    );

    expect(await checkUncheckedChunkTexts()).toEqual({
      checked: 2,
      passed: 1,
      flagged: 1,
      failed: 0,
    });

    expect(check.mock.calls.map(([text]) => text)).toEqual([
      'older chunk\n日本語の説明',
      'newer chunk\n',
    ]);
    const olderRow = await readChunk(older);
    expect(olderRow.content_check_verdict).toBe('passed');
    expect(olderRow.content_check_hash).toBe(olderRow.current_hash);
    expect(olderRow.updated_at_unmoved).toBe(true);
    const newerRow = await readChunk(newer);
    expect(newerRow).toMatchObject({
      content_check_verdict: 'flagged',
      content_check_categories: ['INSULTS'],
      deleted_at: null,
    });
    expect(newerRow.updated_at_unmoved).toBe(true);
    expect(await client`SELECT kind, target_id FROM admin_notifications`).toEqual([
      { kind: 'chunk_text_flagged', target_id: null },
    ]);
    for (const id of [authorGone, deleted]) {
      expect((await readChunk(id)).content_check_verdict).toBeNull();
    }
    expect(await passed(older)).toBe(true);
    expect(await passed(newer)).toBe(false);
  });

  it('puts an edited chunk back in the queue, its earlier pass no longer counts, and the old categories are cleared when it passes', async () => {
    const id = await insertChunk('a chunk', 'rude', '2030-01-01T00:00:00Z');
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS', 'HATE'] });
    await checkUncheckedChunkTexts();
    expect((await readChunk(id)).content_check_categories).toEqual(['INSULTS', 'HATE']);

    await client`UPDATE chunks SET description = 'polite' WHERE id = ${id}`;
    expect(await passed(id)).toBe(false);
    check.mockClear();
    check.mockResolvedValue({ verdict: 'passed' });
    expect(await checkUncheckedChunkTexts()).toMatchObject({ checked: 1, passed: 1 });
    expect(check).toHaveBeenCalledWith('a chunk\npolite');
    expect(await readChunk(id)).toMatchObject({
      content_check_verdict: 'passed',
      content_check_categories: null,
    });
    expect(await passed(id)).toBe(true);
  });

  it('writes nothing to a chunk whose title changed while it was being judged', async () => {
    const id = await insertChunk('before', null, '2030-01-01T00:00:00Z');
    check.mockImplementation(async () => {
      await client`UPDATE chunks SET title = 'after' WHERE id = ${id}`;
      return { verdict: 'passed' };
    });

    expect(await checkUncheckedChunkTexts()).toMatchObject({ checked: 1, passed: 0 });
    const row = await readChunk(id);
    expect(row.content_check_hash).toBeNull();
    expect(row.content_check_verdict).toBeNull();
  });

  it('marks a chunk the check failed on, without moving updated_at, and keeps it out of the queue during the retry back-off', async () => {
    const id = await insertChunk('rejected every time', null, '2030-01-01T00:00:00Z');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedChunkTexts()).toMatchObject({ checked: 1, failed: 1 });
    const row = await readChunk(id);
    expect(row.content_check_failed_at).not.toBeNull();
    expect(row.updated_at_unmoved).toBe(true);

    check.mockClear();
    expect(await checkUncheckedChunkTexts()).toMatchObject({ checked: 0 });
    expect(check).not.toHaveBeenCalled();
  });

  it('judges, for an accepted edit request, the chunk the request belongs to and no other', async () => {
    const other = await insertChunk('another chunk', null, '2030-01-01T00:00:00Z');
    const target = await insertChunk('accepted title', null, '2030-01-01T00:00:01Z');
    const requestId = randomUUID();
    await client`
      INSERT INTO chunk_edit_requests (id, chunk_id, proposer_id, proposed_title, status)
      VALUES (${requestId}, ${target}, ${randomUUID()}, 'accepted title', 'accepted')
    `;
    check.mockResolvedValue({ verdict: 'passed' });

    await checkChunkTextOfEditRequestNow(requestId);

    expect(check.mock.calls).toEqual([['accepted title\n']]);
    expect(await passed(target)).toBe(true);
    expect((await readChunk(other)).content_check_verdict).toBeNull();
  });
});
