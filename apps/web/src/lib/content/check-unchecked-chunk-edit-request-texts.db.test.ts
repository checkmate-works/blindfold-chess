import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import { chunkEditRequestTextPassedSql, chunkEditRequests } from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import {
  checkChunkEditRequestTextNow,
  checkUncheckedChunkEditRequestTexts,
} from './check-unchecked-chunk-edit-request-texts';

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

const schemaName = `chunk_edit_request_text_check_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

/** A fixed write time, to see that recording a verdict does not move `updated_at`. */
const WRITTEN_AT = '2030-01-01T00:00:00.000Z';

async function insertChunk(status: 'draft' | 'published' = 'draft'): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO chunks (id, user_id, title, slug, representative_fen, status)
    VALUES (${id}, ${randomUUID()}, 'a chunk', ${`chunk-${id}`}, '8/8/8/8/8/8/8/8 w - - 0 1',
            ${status})
  `;
  return id;
}

async function insertRequest(
  chunkId: string,
  text: { title?: string | null; description?: string | null; comment?: string | null },
  createdAt: string,
  fields: { proposerId?: string | null; status?: string } = {}
): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO chunk_edit_requests (id, chunk_id, proposer_id, proposed_title,
                                     proposed_description, comment, status, created_at, updated_at)
    VALUES (${id}, ${chunkId}, ${fields.proposerId === undefined ? randomUUID() : fields.proposerId},
            ${text.title ?? null}, ${text.description ?? null}, ${text.comment ?? null},
            ${fields.status ?? 'pending'}, ${createdAt}, ${WRITTEN_AT})
  `;
  return id;
}

async function readRequest(id: string) {
  const [row] = await client`
    SELECT content_check_hash, content_check_verdict, content_check_categories,
           content_check_failed_at, status, updated_at = ${WRITTEN_AT}::timestamptz AS updated_at_unmoved,
           encode(sha256(convert_to(
             coalesce(proposed_title, '') || E'\\n' || coalesce(proposed_description, '')
               || E'\\n' || coalesce(comment, ''), 'UTF8')), 'hex') AS current_hash
    FROM chunk_edit_requests WHERE id = ${id}
  `;
  return row!;
}

async function passed(id: string): Promise<boolean | null> {
  const db = state.db as ReturnType<typeof drizzle>;
  const [row] = await db
    .select({ passed: chunkEditRequestTextPassedSql() })
    .from(chunkEditRequests)
    .where(eq(chunkEditRequests.id, id));
  return row!.passed;
}

describe('chunk edit request text check in PostgreSQL', () => {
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

  it('takes the requests on live draft chunks oldest first, resolved ones included, and records the hash of the three fields it judged without moving updated_at', async () => {
    const draft = await insertChunk();
    const newer = await insertRequest(draft, { comment: 'newer' }, '2030-01-01T00:00:02Z');
    const older = await insertRequest(
      draft,
      { title: '新しい題名', description: 'better words', comment: 'why' },
      '2030-01-01T00:00:01Z',
      { status: 'rejected' }
    );
    const published = await insertChunk('published');
    const onPublished = await insertRequest(published, { comment: 'x' }, '2030-01-01T00:00:00Z');
    const deletedChunk = await insertChunk();
    const onDeleted = await insertRequest(deletedChunk, { comment: 'x' }, '2030-01-01T00:00:00Z');
    await client`UPDATE chunks SET deleted_at = now() WHERE id = ${deletedChunk}`;
    const proposerGone = await insertRequest(draft, { comment: 'x' }, '2030-01-01T00:00:00Z', {
      proposerId: null,
    });
    check.mockImplementation(async (text) =>
      text === '\n\nnewer' ? { verdict: 'flagged', categories: ['INSULTS'] } : { verdict: 'passed' }
    );

    expect(await checkUncheckedChunkEditRequestTexts()).toEqual({
      checked: 2,
      passed: 1,
      flagged: 1,
      failed: 0,
    });

    expect(check.mock.calls.map(([text]) => text)).toEqual([
      '新しい題名\nbetter words\nwhy',
      '\n\nnewer',
    ]);
    const olderRow = await readRequest(older);
    expect(olderRow).toMatchObject({ content_check_verdict: 'passed', status: 'rejected' });
    expect(olderRow.content_check_hash).toBe(olderRow.current_hash);
    expect(olderRow.updated_at_unmoved).toBe(true);
    expect(await readRequest(newer)).toMatchObject({
      content_check_verdict: 'flagged',
      content_check_categories: ['INSULTS'],
      status: 'pending',
    });
    expect(await client`SELECT kind, target_id FROM admin_notifications`).toEqual([
      { kind: 'chunk_edit_request_text_flagged', target_id: null },
    ]);
    for (const id of [onPublished, onDeleted, proposerGone]) {
      expect((await readRequest(id)).content_check_verdict).toBeNull();
    }
    expect(await passed(older)).toBe(true);
    expect(await passed(newer)).toBe(false);
  });

  it('judges the one request it is given right after it is submitted', async () => {
    const draft = await insertChunk();
    const earlier = await insertRequest(draft, { comment: 'earlier' }, '2030-01-01T00:00:00Z');
    const submitted = await insertRequest(draft, { title: 'A name' }, '2030-01-01T00:00:01Z');
    check.mockResolvedValue({ verdict: 'passed' });

    await checkChunkEditRequestTextNow(submitted);

    expect(check.mock.calls).toEqual([['A name\n\n']]);
    expect(await passed(submitted)).toBe(true);
    // Never judged: neither passed nor flagged.
    expect(await passed(earlier)).toBeNull();
  });

  it('writes nothing to a request whose text changed while it was being judged, and a changed text no longer counts as passed', async () => {
    const draft = await insertChunk();
    const id = await insertRequest(draft, { comment: 'before' }, '2030-01-01T00:00:00Z');
    check.mockImplementationOnce(async () => {
      await client`UPDATE chunk_edit_requests SET comment = 'after' WHERE id = ${id}`;
      return { verdict: 'passed' };
    });

    expect(await checkUncheckedChunkEditRequestTexts()).toMatchObject({ checked: 1, passed: 0 });
    expect((await readRequest(id)).content_check_hash).toBeNull();

    check.mockResolvedValue({ verdict: 'passed' });
    await checkUncheckedChunkEditRequestTexts();
    expect(await passed(id)).toBe(true);
    await client`UPDATE chunk_edit_requests SET comment = 'changed again' WHERE id = ${id}`;
    expect(await passed(id)).toBe(false);
  });

  it('marks a request the check failed on and keeps it out of the queue during the retry back-off', async () => {
    const draft = await insertChunk();
    const id = await insertRequest(draft, { comment: 'rejected' }, '2030-01-01T00:00:00Z');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedChunkEditRequestTexts()).toMatchObject({ checked: 1, failed: 1 });
    const row = await readRequest(id);
    expect(row.content_check_failed_at).not.toBeNull();
    expect(row.updated_at_unmoved).toBe(true);

    check.mockClear();
    expect(await checkUncheckedChunkEditRequestTexts()).toMatchObject({ checked: 0 });
    expect(check).not.toHaveBeenCalled();
  });
});
