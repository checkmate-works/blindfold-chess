import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import { addTextCheckColumns } from '@/lib/db/__test-support__/text-check-columns';
import { positionEditRequestTextPassedSql, positionEditRequests } from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import {
  checkPositionEditRequestTextNow,
  checkUncheckedPositionEditRequestTexts,
} from './check-unchecked-position-edit-request-texts';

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

const schemaName = `position_edit_request_text_check_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

/** A fixed write time, to see that recording a verdict does not move `updated_at`. */
const WRITTEN_AT = '2030-01-01T00:00:00.000Z';

async function insertProblem(
  fields: { type?: string; userId?: string | null } = {}
): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO positions (id, user_id, type, title, fen)
    VALUES (${id}, ${fields.userId === undefined ? randomUUID() : fields.userId},
            ${fields.type ?? 'puzzle'}, 'a problem', '8/8/8/8/8/8/8/8 w - - 0 1')
  `;
  return id;
}

async function insertRequest(
  positionId: string,
  comment: string | null,
  createdAt: string,
  fields: { proposerId?: string | null; status?: string } = {}
): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO position_edit_requests (id, position_id, proposer_id, proposed_theme_ids,
                                        proposed_chunk_ids, comment, status, created_at,
                                        updated_at)
    VALUES (${id}, ${positionId},
            ${fields.proposerId === undefined ? randomUUID() : fields.proposerId},
            ${JSON.stringify([randomUUID()])}::text::jsonb, '[]'::jsonb, ${comment}, ${fields.status ?? 'accepted'},
            ${createdAt}, ${WRITTEN_AT})
  `;
  return id;
}

async function readRequest(id: string) {
  const [row] = await client`
    SELECT content_check_hash, content_check_verdict, content_check_categories,
           content_check_failed_at, status, updated_at = ${WRITTEN_AT}::timestamptz AS updated_at_unmoved,
           encode(sha256(convert_to(coalesce(comment, ''), 'UTF8')), 'hex') AS current_hash
    FROM position_edit_requests WHERE id = ${id}
  `;
  return row!;
}

async function passed(id: string): Promise<boolean | null> {
  const db = state.db as ReturnType<typeof drizzle>;
  const [row] = await db
    .select({ passed: positionEditRequestTextPassedSql() })
    .from(positionEditRequests)
    .where(eq(positionEditRequests.id, id));
  return row!.passed;
}

describe('problem edit request text check in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    for (const table of ['positions', 'position_edit_requests', 'admin_notifications']) {
      await client`CREATE TABLE ${client(table)} (LIKE ${client(`public.${table}`)} INCLUDING ALL)`;
    }
    await addTextCheckColumns(client, ['positions', 'position_edit_requests']);
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    check.mockReset();
    await client`TRUNCATE positions, position_edit_requests, admin_notifications`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('judges the comments on live problems oldest first, resolved requests included, and records the comment hash without moving updated_at', async () => {
    const problem = await insertProblem();
    const newer = await insertRequest(problem, 'newer', '2030-01-01T00:00:02Z', {
      status: 'pending',
    });
    const older = await insertRequest(problem, 'なぜなら', '2030-01-01T00:00:01Z', {
      status: 'rejected',
    });
    const withoutComment = await insertRequest(problem, null, '2030-01-01T00:00:00Z');
    const removed = await insertRequest(problem, 'x', '2030-01-01T00:00:00Z', {
      status: 'removed',
    });
    const proposerGone = await insertRequest(problem, 'x', '2030-01-01T00:00:00Z', {
      proposerId: null,
    });
    const deletedProblem = await insertProblem();
    const onDeleted = await insertRequest(deletedProblem, 'x', '2030-01-01T00:00:00Z');
    await client`UPDATE positions SET deleted_at = now() WHERE id = ${deletedProblem}`;
    const onSequence = await insertRequest(
      await insertProblem({ type: 'sequence' }),
      'x',
      '2030-01-01T00:00:00Z'
    );
    check.mockImplementation(async (text) =>
      text === 'newer' ? { verdict: 'flagged', categories: ['INSULTS'] } : { verdict: 'passed' }
    );

    expect(await checkUncheckedPositionEditRequestTexts()).toEqual({
      checked: 2,
      passed: 1,
      flagged: 1,
      failed: 0,
    });

    expect(check.mock.calls.map(([text]) => text)).toEqual(['なぜなら', 'newer']);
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
      { kind: 'position_edit_request_text_flagged', target_id: null },
    ]);
    for (const id of [withoutComment, removed, proposerGone, onDeleted, onSequence]) {
      expect((await readRequest(id)).content_check_verdict).toBeNull();
    }
    expect(await passed(older)).toBe(true);
    expect(await passed(newer)).toBe(false);
  });

  it('counts a request without a comment as passed without ever judging it, right after its submit too', async () => {
    const problem = await insertProblem();
    const tagsOnly = await insertRequest(problem, null, '2030-01-01T00:00:00Z');

    await checkPositionEditRequestTextNow(tagsOnly);

    expect(check).not.toHaveBeenCalled();
    expect((await readRequest(tagsOnly)).content_check_verdict).toBeNull();
    expect(await passed(tagsOnly)).toBe(true);
  });

  it('judges the one request it is given right after it is submitted', async () => {
    const problem = await insertProblem();
    const earlier = await insertRequest(problem, 'earlier', '2030-01-01T00:00:00Z');
    const submitted = await insertRequest(problem, 'a reason', '2030-01-01T00:00:01Z');
    check.mockResolvedValue({ verdict: 'passed' });

    await checkPositionEditRequestTextNow(submitted);

    expect(check.mock.calls).toEqual([['a reason']]);
    expect(await passed(submitted)).toBe(true);
    // Never judged: neither passed nor flagged.
    expect(await passed(earlier)).toBeNull();
  });

  it('marks a request the check failed on and keeps it out of the queue during the retry back-off', async () => {
    const problem = await insertProblem();
    const id = await insertRequest(problem, 'rejected', '2030-01-01T00:00:00Z');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedPositionEditRequestTexts()).toMatchObject({ checked: 1, failed: 1 });
    const row = await readRequest(id);
    expect(row.content_check_failed_at).not.toBeNull();
    expect(row.updated_at_unmoved).toBe(true);

    check.mockClear();
    expect(await checkUncheckedPositionEditRequestTexts()).toMatchObject({ checked: 0 });
    expect(check).not.toHaveBeenCalled();
  });
});
