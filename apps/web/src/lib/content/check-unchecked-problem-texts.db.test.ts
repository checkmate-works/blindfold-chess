import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { createHash, randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import { addTextCheckColumns } from '@/lib/db/__test-support__/text-check-columns';
import { positions, problemTextPassedSql } from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import { checkUncheckedProblemTexts } from './check-unchecked-problem-texts';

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

const schemaName = `problem_text_check_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

/** A fixed write time, to see that recording a verdict does not move `updated_at`. */
const WRITTEN_AT = '2030-01-01T00:00:00.000Z';

async function insertProblem(
  title: string,
  description: string | null,
  createdAt: string,
  fields: { userId?: string | null; type?: 'puzzle' | 'memory' | 'sequence' } = {}
): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO positions (id, user_id, type, title, description, fen, created_at, updated_at)
    VALUES (${id}, ${fields.userId === undefined ? randomUUID() : fields.userId},
            ${fields.type ?? 'puzzle'}, ${title}, ${description}, '8/8/8/8/8/8/8/8 w - - 0 1',
            ${createdAt}, ${WRITTEN_AT})
  `;
  return id;
}

/** Adds a solution whose moves carry `notes`, in order. */
async function insertSolution(positionId: string, notes: (string | null)[], createdAt: string) {
  const moves = notes.map((note) => ({ san: 'e4', note }));
  await client`
    INSERT INTO puzzle_solutions (position_id, solution_moves, created_at)
    VALUES (${positionId}, ${JSON.stringify(moves)}::jsonb, ${createdAt})
  `;
}

async function readProblem(id: string) {
  const [row] = await client`
    SELECT content_check_hash, content_check_verdict, content_check_categories,
           content_check_failed_at, deleted_at, updated_at = ${WRITTEN_AT}::timestamptz AS updated_at_unmoved
    FROM positions WHERE id = ${id}
  `;
  return row!;
}

const sha256Hex = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

async function passed(id: string): Promise<boolean | null> {
  const db = state.db as ReturnType<typeof drizzle>;
  const [row] = await db
    .select({ passed: problemTextPassedSql() })
    .from(positions)
    .where(eq(positions.id, id));
  return row!.passed;
}

describe('problem text check in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE positions (LIKE public.positions INCLUDING ALL)`;
    await client`CREATE TABLE puzzle_solutions (LIKE public.puzzle_solutions INCLUDING ALL)`;
    await addTextCheckColumns(client, ['positions']);
    await client`CREATE TABLE admin_notifications (LIKE public.admin_notifications INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    check.mockReset();
    await client`TRUNCATE positions, puzzle_solutions, admin_notifications`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  it('takes live puzzles and position-memory problems with an author oldest first, title, description and notes as one text, and records the hash of the text it judged without moving updated_at', async () => {
    const newer = await insertProblem('newer puzzle', null, '2030-01-01T00:00:02Z');
    const older = await insertProblem('older puzzle', '日本語の説明', '2030-01-01T00:00:01Z');
    await insertSolution(older, ['second line'], '2030-01-01T00:00:02Z');
    await insertSolution(older, ['first', null, '', 'third'], '2030-01-01T00:00:01Z');
    const memory = await insertProblem('memory problem', 'a mate', '2030-01-01T00:00:03Z', {
      type: 'memory',
    });
    const sequence = await insertProblem('a sequence', null, '2030-01-01T00:00:00Z', {
      type: 'sequence',
    });
    const authorGone = await insertProblem('no account', null, '2030-01-01T00:00:00Z', {
      userId: null,
    });
    const deleted = await insertProblem('deleted puzzle', null, '2030-01-01T00:00:00Z');
    await client`UPDATE positions SET deleted_at = now() WHERE id = ${deleted}`;
    check.mockImplementation(async (text) =>
      text === 'newer puzzle\n'
        ? { verdict: 'flagged', categories: ['INSULTS'] }
        : { verdict: 'passed' }
    );

    expect(await checkUncheckedProblemTexts()).toEqual({
      checked: 3,
      passed: 2,
      flagged: 1,
      failed: 0,
    });

    expect(check.mock.calls.map(([text]) => text)).toEqual([
      'older puzzle\n日本語の説明\nfirst\nthird\nsecond line',
      'newer puzzle\n',
      'memory problem\na mate',
    ]);
    const olderRow = await readProblem(older);
    expect(olderRow.content_check_verdict).toBe('passed');
    expect(olderRow.content_check_hash).toBe(
      sha256Hex('older puzzle\n日本語の説明\nfirst\nthird\nsecond line')
    );
    expect(olderRow.updated_at_unmoved).toBe(true);
    const newerRow = await readProblem(newer);
    expect(newerRow).toMatchObject({
      content_check_verdict: 'flagged',
      content_check_categories: ['INSULTS'],
      deleted_at: null,
    });
    expect(newerRow.updated_at_unmoved).toBe(true);
    expect(await client`SELECT kind, target_id FROM admin_notifications`).toEqual([
      { kind: 'problem_text_flagged', target_id: null },
    ]);
    for (const id of [authorGone, deleted, sequence]) {
      expect((await readProblem(id)).content_check_verdict).toBeNull();
    }
    expect(await passed(older)).toBe(true);
    expect(await passed(memory)).toBe(true);
    expect(await passed(newer)).toBe(false);
  });

  it('puts an edited puzzle back in the queue, its earlier pass no longer counts, and the old categories are cleared when it passes', async () => {
    const id = await insertProblem('a puzzle', 'rude', '2030-01-01T00:00:00Z');
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS', 'HATE'] });
    await checkUncheckedProblemTexts();
    expect((await readProblem(id)).content_check_categories).toEqual(['INSULTS', 'HATE']);

    await client`UPDATE positions SET description = 'polite' WHERE id = ${id}`;
    expect(await passed(id)).toBe(false);
    check.mockClear();
    check.mockResolvedValue({ verdict: 'passed' });
    expect(await checkUncheckedProblemTexts()).toMatchObject({ checked: 1, passed: 1 });
    expect(check).toHaveBeenCalledWith('a puzzle\npolite');
    expect(await readProblem(id)).toMatchObject({
      content_check_verdict: 'passed',
      content_check_categories: null,
    });
    expect(await passed(id)).toBe(true);
  });

  it('puts a puzzle back in the queue when only a note changed', async () => {
    const id = await insertProblem('a puzzle', null, '2030-01-01T00:00:00Z');
    await insertSolution(id, ['polite'], '2030-01-01T00:00:00Z');
    check.mockResolvedValue({ verdict: 'passed' });
    await checkUncheckedProblemTexts();
    expect(await passed(id)).toBe(true);

    await client`
      UPDATE puzzle_solutions SET solution_moves = ${JSON.stringify([{ san: 'e4', note: 'rude' }])}::jsonb
      WHERE position_id = ${id}
    `;
    expect(await passed(id)).toBe(false);
    await checkUncheckedProblemTexts();
    expect(check).toHaveBeenLastCalledWith('a puzzle\n\nrude');
  });

  it('writes nothing to a puzzle whose title changed while it was being judged', async () => {
    const id = await insertProblem('before', null, '2030-01-01T00:00:00Z');
    check.mockImplementation(async () => {
      await client`UPDATE positions SET title = 'after' WHERE id = ${id}`;
      return { verdict: 'passed' };
    });

    expect(await checkUncheckedProblemTexts()).toMatchObject({ checked: 1, passed: 0 });
    const row = await readProblem(id);
    expect(row.content_check_hash).toBeNull();
    expect(row.content_check_verdict).toBeNull();
  });

  it('marks a puzzle the check failed on, without moving updated_at, and keeps it out of the queue during the retry back-off', async () => {
    const id = await insertProblem('rejected every time', null, '2030-01-01T00:00:00Z');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedProblemTexts()).toMatchObject({ checked: 1, failed: 1 });
    const row = await readProblem(id);
    expect(row.content_check_failed_at).not.toBeNull();
    expect(row.updated_at_unmoved).toBe(true);

    check.mockClear();
    expect(await checkUncheckedProblemTexts()).toMatchObject({ checked: 0 });
    expect(check).not.toHaveBeenCalled();
  });
});
