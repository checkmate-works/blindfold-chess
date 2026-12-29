import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import { addTextCheckColumns } from '@/lib/db/__test-support__/text-check-columns';
import { positionContentRevisions, problemRevisionTextSql } from '@/lib/db/schema';
import { LOCAL_DATABASE_URL } from '@/lib/local-supabase';

import {
  checkProblemRevisionTextsNow,
  checkUncheckedProblemRevisionTexts,
} from './check-unchecked-problem-revision-texts';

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

const schemaName = `problem_revision_text_check_test_${randomUUID().replaceAll('-', '')}`;
const client = postgres(LOCAL_DATABASE_URL, {
  max: 5,
  connection: { search_path: schemaName },
  connect_timeout: 3,
});

const FEN_BEFORE = '8/8/8/8/8/8/8/8 w - - 0 1';
const FEN_AFTER = '8/8/8/8/8/8/8/8 b - - 0 1';

async function insertProblem(
  fields: { userId?: string | null; type?: 'puzzle' | 'memory' | 'sequence' } = {}
): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO positions (id, user_id, type, title, fen)
    VALUES (${id}, ${fields.userId === undefined ? randomUUID() : fields.userId},
            ${fields.type ?? 'puzzle'}, 'the current title', ${FEN_AFTER})
  `;
  return id;
}

/** Adds an edit; `changes` is any JSON, since the column has no schema in the database. */
async function insertRevision(
  positionId: string,
  changes: unknown,
  createdAt = '2030-01-01T00:00:00Z'
): Promise<string> {
  const id = randomUUID();
  await client`
    INSERT INTO position_content_revisions (id, position_id, changes, created_at)
    VALUES (${id}, ${positionId}, ${JSON.stringify(changes)}::text::jsonb, ${createdAt})
  `;
  return id;
}

const titleChange = (from: string, to: string) => ({ title: { from, to } });

async function readRevision(id: string) {
  const [row] = await client`
    SELECT content_check_verdict, content_check_categories, content_check_failed_at
    FROM position_content_revisions WHERE id = ${id}
  `;
  return row!;
}

async function textOf(changes: unknown): Promise<string> {
  const id = await insertRevision(await insertProblem(), changes);
  const db = state.db as ReturnType<typeof drizzle>;
  const [row] = await db
    .select({ text: problemRevisionTextSql() })
    .from(positionContentRevisions)
    .where(eq(positionContentRevisions.id, id));
  return row!.text;
}

const judgedTexts = () => check.mock.calls.map(([text]) => text);

describe('problem revision text check in PostgreSQL', () => {
  beforeAll(async () => {
    await client`CREATE SCHEMA ${client(schemaName)}`;
    await client`CREATE TABLE positions (LIKE public.positions INCLUDING ALL)`;
    await client`CREATE TABLE position_content_revisions (LIKE public.position_content_revisions INCLUDING ALL)`;
    await addTextCheckColumns(client, ['positions', 'position_content_revisions']);
    await client`CREATE TABLE admin_notifications (LIKE public.admin_notifications INCLUDING ALL)`;
    state.db = drizzle(client);
  });
  beforeEach(async () => {
    check.mockReset();
    await client`TRUNCATE positions, position_content_revisions, admin_notifications`;
  });
  afterAll(async () => {
    await client`DROP SCHEMA ${client(schemaName)} CASCADE`;
    await client.end();
  });

  describe('the text of an edit', () => {
    it('is the title and the description before and after, then the notes of both solutions, without the moves and the FEN', async () => {
      const text = await textOf({
        title: { from: 'old title', to: '新しい題名' },
        description: { from: 'old description', to: 'new "quoted"\ndescription' },
        fen: { from: FEN_BEFORE, to: FEN_AFTER },
        solutionMoves: {
          from: [
            [
              { san: 'Qh7+', note: 'old note' },
              { san: 'Kf8', note: null },
            ],
            [{ san: 'Bg5', note: 'old alternative' }],
          ],
          to: [
            [
              { san: 'Nf3', note: '' },
              { san: 'Nc6', note: 'new note' },
            ],
          ],
        },
      });

      const [titleFrom, titleTo, descriptionFrom, ...rest] = text.split('\n');
      expect([titleFrom, titleTo, descriptionFrom]).toEqual([
        'old title',
        '新しい題名',
        'old description',
      ]);
      expect(rest.slice(0, 2)).toEqual(['new "quoted"', 'description']);
      // `jsonb` does not keep the order of `from` and `to`.
      expect(rest.slice(2).sort()).toEqual(['new note', 'old alternative', 'old note']);
      expect(text).not.toMatch(/Qh7|Kf8|Bg5|Nf3|Nc6|8\/8/);
    });

    it('leaves out a side that is null or empty, with no blank line for it', async () => {
      expect(
        await textOf({
          title: { from: '', to: 'a title' },
          description: { from: null, to: 'a description' },
        })
      ).toBe('a title\na description');
    });

    it('is empty when only the FEN or moves without notes changed', async () => {
      expect(await textOf({ fen: { from: FEN_BEFORE, to: FEN_AFTER } })).toBe('');
      expect(
        await textOf({
          solutionMoves: {
            from: [[{ san: 'e4', note: null }]],
            to: [[{ san: 'd4', note: null }]],
          },
        })
      ).toBe('');
    });

    it.each([
      ['an array', []],
      ['a string', 'title'],
      ['null', null],
      ['fields that are not from/to pairs', { title: 'x', description: 3, solutionMoves: 'y' }],
      [
        'sides of another type',
        {
          title: { from: 1, to: { a: 'b' } },
          description: { from: ['x'], to: true },
          solutionMoves: { from: 'x', to: [3, [null, { note: 4 }, { san: 'e4' }]] },
        },
      ],
    ])('is empty, not an error, when `changes` is %s', async (_name, changes) => {
      expect(await textOf(changes)).toBe('');
    });

    it('keeps the well-formed part of a `changes` whose other part is malformed', async () => {
      expect(await textOf({ title: { from: 'kept', to: 7 }, solutionMoves: [] })).toBe('kept');
    });
  });

  it('takes the rows with text of live problems with an author, oldest first, and records each verdict', async () => {
    const puzzle = await insertProblem();
    const memory = await insertProblem({ type: 'memory' });
    const newer = await insertRevision(puzzle, titleChange('b', 'c'), '2030-01-01T00:00:03Z');
    const older = await insertRevision(puzzle, titleChange('a', 'b'), '2030-01-01T00:00:01Z');
    const ofMemory = await insertRevision(memory, titleChange('m', 'n'), '2030-01-01T00:00:02Z');

    const withoutText = await insertRevision(puzzle, {
      fen: { from: FEN_BEFORE, to: FEN_AFTER },
    });
    const deletedProblem = await insertProblem();
    const ofDeleted = await insertRevision(deletedProblem, titleChange('gone', 'gone too'));
    await client`UPDATE positions SET deleted_at = now() WHERE id = ${deletedProblem}`;
    const ofAuthorGone = await insertRevision(
      await insertProblem({ userId: null }),
      titleChange('no', 'account')
    );
    const ofSequence = await insertRevision(
      await insertProblem({ type: 'sequence' }),
      titleChange('a', 'sequence')
    );
    check.mockImplementation(async (text) =>
      text === 'b\nc' ? { verdict: 'flagged', categories: ['INSULTS'] } : { verdict: 'passed' }
    );

    expect(await checkUncheckedProblemRevisionTexts()).toEqual({
      checked: 3,
      passed: 2,
      flagged: 1,
      failed: 0,
    });

    expect(judgedTexts()).toEqual(['a\nb', 'm\nn', 'b\nc']);
    expect(await readRevision(older)).toMatchObject({
      content_check_verdict: 'passed',
      content_check_categories: null,
    });
    expect((await readRevision(ofMemory)).content_check_verdict).toBe('passed');
    expect(await readRevision(newer)).toMatchObject({
      content_check_verdict: 'flagged',
      content_check_categories: ['INSULTS'],
    });
    for (const id of [withoutText, ofDeleted, ofAuthorGone, ofSequence]) {
      expect((await readRevision(id)).content_check_verdict).toBeNull();
    }
    expect(await client`SELECT kind, target_id FROM admin_notifications`).toEqual([
      { kind: 'problem_revision_text_flagged', target_id: null },
    ]);
  });

  it('does not judge a row again once it has a verdict, even after the problem was edited again', async () => {
    const problem = await insertProblem();
    await insertRevision(problem, titleChange('a', 'b'), '2030-01-01T00:00:01Z');
    check.mockResolvedValue({ verdict: 'flagged', categories: ['HATE'] });
    await checkUncheckedProblemRevisionTexts();

    check.mockClear();
    check.mockResolvedValue({ verdict: 'passed' });
    await insertRevision(problem, titleChange('b', 'c'), '2030-01-01T00:00:02Z');
    expect(await checkUncheckedProblemRevisionTexts()).toMatchObject({ checked: 1, passed: 1 });
    expect(judgedTexts()).toEqual(['b\nc']);
  });

  it('keeps the verdict another run wrote while the row was being judged, without a second notification', async () => {
    const id = await insertRevision(await insertProblem(), titleChange('a', 'b'));
    check.mockImplementation(async () => {
      await client`UPDATE position_content_revisions SET content_check_verdict = 'passed' WHERE id = ${id}`;
      return { verdict: 'flagged', categories: ['INSULTS'] };
    });

    expect(await checkUncheckedProblemRevisionTexts()).toMatchObject({ checked: 1, flagged: 0 });
    expect((await readRevision(id)).content_check_verdict).toBe('passed');
    expect(await client`SELECT kind FROM admin_notifications`).toEqual([]);
  });

  it('marks a row the check failed on and keeps it out of the queue during the retry back-off', async () => {
    const id = await insertRevision(await insertProblem(), titleChange('a', 'b'));
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedProblemRevisionTexts()).toMatchObject({ checked: 1, failed: 1 });
    expect((await readRevision(id)).content_check_failed_at).not.toBeNull();

    check.mockClear();
    expect(await checkUncheckedProblemRevisionTexts()).toMatchObject({ checked: 0 });
    expect(check).not.toHaveBeenCalled();
  });

  it('judges only the rows of the problem that was just written', async () => {
    const edited = await insertProblem();
    await insertRevision(edited, titleChange('a', 'b'), '2030-01-01T00:00:02Z');
    await insertRevision(edited, titleChange('b', 'c'), '2030-01-01T00:00:03Z');
    const ofOther = await insertRevision(
      await insertProblem(),
      titleChange('x', 'y'),
      '2030-01-01T00:00:01Z'
    );
    check.mockResolvedValue({ verdict: 'passed' });

    await checkProblemRevisionTextsNow(edited);

    expect(judgedTexts()).toEqual(['a\nb', 'b\nc']);
    expect((await readRevision(ofOther)).content_check_verdict).toBeNull();
  });
});
