import * as Sentry from '@sentry/nextjs';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import { TEXT_CHECK_BATCH_SIZE, TextCheckFailure } from '@/lib/content/text-check-queue';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { puzzleTextHashSql } from '@/lib/db/schema';
import { captureError } from '@/lib/sentry/capture-error';

import {
  type FakeCheckedRow,
  type createFakeCheckQueue,
  sha256Hex,
} from './__test-support__/fake-check-queue';
import { checkPuzzleTextNow, checkUncheckedPuzzleTexts } from './check-unchecked-puzzle-texts';

/**
 * The run against an in-memory `positions` table (`fake-check-queue.ts`). The
 * back-off, stopping and budget rules are `judgeTextQueue`'s and are covered
 * by the post job's tests.
 */

type PuzzleRow = FakeCheckedRow & {
  userId: string | null;
  title: string;
  description: string | null;
  type: 'puzzle' | 'memory';
  /** The notes on the solution's moves, in order. */
  notes: string[];
  deletedAt: Date | null;
};

const judgedText = (puzzle: PuzzleRow): string =>
  [puzzle.title, puzzle.description ?? '', ...puzzle.notes].join('\n');

const fake = vi.hoisted(() => ({
  queue: undefined as unknown as ReturnType<typeof createFakeCheckQueue<PuzzleRow>>,
}));
const queue = () => fake.queue;

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@/lib/db', async () => {
  const { createFakeCheckQueue: create } = await import('./__test-support__/fake-check-queue');
  fake.queue = create<PuzzleRow>({
    idColumnSql: '"positions"."id"',
    judgedText: (puzzle) => judgedText(puzzle),
    inPopulation: (puzzle) =>
      puzzle.type === 'puzzle' && puzzle.deletedAt === null && puzzle.userId !== null,
  });
  return { ...(await actualDbSchema()), db: fake.queue.db };
});

vi.mock('@/lib/content/text-check', () => ({
  checkText: vi.fn(),
  TextCheckBudgetExhaustedError: class TextCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@/lib/sentry/capture-error');
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }));

const check = vi.mocked(checkText);

function addPuzzle(id: string, overrides: Partial<PuzzleRow> = {}): PuzzleRow {
  const row: PuzzleRow = {
    id,
    userId: `author-of-${id}`,
    title: `title of ${id}`,
    description: `description of ${id}`,
    type: 'puzzle',
    notes: [],
    deletedAt: null,
    contentCheckHash: null,
    contentCheckVerdict: null,
    contentCheckCategories: null,
    contentCheckFailedAt: null,
    ...overrides,
  };
  queue().rows.push(row);
  return row;
}

const PUZZLE_TEXT_HASH_SQL = new PgDialect().sqlToQuery(puzzleTextHashSql()).sql;

beforeEach(() => {
  queue().reset();
  check.mockReset();
  notifyAdmins.mockReset();
  vi.mocked(captureError).mockReset();
  vi.mocked(Sentry.captureMessage).mockReset();
});

describe('checkUncheckedPuzzleTexts', () => {
  it('ends after the one query when no puzzle is unchecked', async () => {
    const puzzle = addPuzzle('checked');
    puzzle.contentCheckHash = sha256Hex(judgedText(puzzle));
    puzzle.contentCheckVerdict = 'passed';

    expect(await checkUncheckedPuzzleTexts()).toEqual({
      checked: 0,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(queue().selectCalls).toBe(1);
    expect(check).not.toHaveBeenCalled();
  });

  it('judges the title, description and move notes as one text, and records passed against its hash without touching updated_at', async () => {
    const row = addPuzzle('c1', {
      title: 'Greek gift',
      description: 'Bxh7+ and Ng5+',
      notes: ['the sacrifice'],
    });
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedPuzzleTexts()).toEqual({
      checked: 1,
      passed: 1,
      flagged: 0,
      failed: 0,
    });
    expect(check).toHaveBeenCalledWith('Greek gift\nBxh7+ and Ng5+\nthe sacrifice');
    expect(row).toMatchObject({
      contentCheckHash: sha256Hex('Greek gift\nBxh7+ and Ng5+\nthe sacrifice'),
      contentCheckVerdict: 'passed',
    });
    const set = queue().updateSets[0]!;
    // The check columns, and `updated_at` set to itself so that Drizzle does not refresh it.
    expect(Object.keys(set).sort()).toEqual([
      'contentCheckCategories',
      'contentCheckFailedAt',
      'contentCheckHash',
      'contentCheckVerdict',
      'updatedAt',
    ]);
    expect(queue().render(set.contentCheckHash)).toBe(PUZZLE_TEXT_HASH_SQL);
    expect(queue().render(set.updatedAt)).toBe('"positions"."updated_at"');
    expect(notifyAdmins).not.toHaveBeenCalled();
  });

  it('judges a puzzle without a description as its title and a newline', async () => {
    addPuzzle('c1', { title: 'Untitled', description: null });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkUncheckedPuzzleTexts();

    expect(check).toHaveBeenCalledWith('Untitled\n');
  });

  it('records flagged without removing the puzzle, notifies the admin inbox, and warns in Sentry with counts only', async () => {
    const row = addPuzzle('c1', { title: 'something rude' });
    addPuzzle('c2');
    check
      .mockResolvedValueOnce({ verdict: 'flagged', categories: ['INSULTS'] })
      .mockResolvedValueOnce({ verdict: 'passed' });

    expect(await checkUncheckedPuzzleTexts()).toEqual({
      checked: 2,
      passed: 1,
      flagged: 1,
      failed: 0,
    });
    expect(row).toMatchObject({
      contentCheckVerdict: 'flagged',
      contentCheckCategories: ['INSULTS'],
      deletedAt: null,
    });
    expect(notifyAdmins.mock.calls.map((call) => call[1])).toEqual([
      { kind: 'puzzle_text_flagged' },
    ]);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('puzzle-text-check-flagged', {
      level: 'warning',
      extra: { flagged: 1, checked: 2 },
    });
    expect(JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls)).not.toMatch(
      /c1|c2|rude|INSULTS|author/
    );
  });

  it('does not write the verdict when the title or description was edited while it was being judged', async () => {
    const row = addPuzzle('c1', { description: 'before' });
    check.mockImplementation(async () => {
      row.description = 'after';
      return { verdict: 'passed' };
    });

    expect(await checkUncheckedPuzzleTexts()).toMatchObject({ checked: 1, passed: 0 });
    expect(row.contentCheckHash).toBeNull();
    expect(row.contentCheckVerdict).toBeNull();
  });

  it('re-checks a puzzle whose verdict was recorded for an earlier title, and clears the old categories when it passes', async () => {
    const row = addPuzzle('c1', { title: 'old title' });
    check.mockResolvedValueOnce({ verdict: 'flagged', categories: ['HATE'] });
    await checkUncheckedPuzzleTexts();
    expect(row.contentCheckCategories).toEqual(['HATE']);

    row.title = 'new title';
    check.mockResolvedValueOnce({ verdict: 'passed' });
    expect(await checkUncheckedPuzzleTexts()).toMatchObject({ checked: 1, passed: 1 });

    expect(check).toHaveBeenLastCalledWith(`new title\n${row.description}`);
    expect(row).toMatchObject({
      contentCheckHash: sha256Hex(judgedText(row)),
      contentCheckVerdict: 'passed',
      contentCheckCategories: null,
    });
  });

  it('marks a puzzle the check failed on with the failure time, leaves updated_at alone, and warns with counts only', async () => {
    const row = addPuzzle('c1');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedPuzzleTexts()).toMatchObject({ checked: 1, failed: 1 });
    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
    const set = queue().updateSets[0]!;
    expect(Object.keys(set).sort()).toEqual(['contentCheckFailedAt', 'updatedAt']);
    expect(queue().render(set.updatedAt)).toBe('"positions"."updated_at"');
    expect(Sentry.captureMessage).toHaveBeenCalledWith('puzzle-text-check-cron-failed', {
      level: 'warning',
      extra: { failed: 1, checked: 1 },
    });
  });

  it('queues live puzzles with an author whose verdict is not for the current text, oldest first', async () => {
    addPuzzle('live');
    addPuzzle('memory problem', { type: 'memory' });
    addPuzzle('deleted', { deletedAt: new Date() });
    addPuzzle('author-gone', { userId: null });
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedPuzzleTexts()).toMatchObject({ checked: 1 });

    const where = queue().selectWhere;
    expect(where).toContain('"positions"."type" = $1');
    expect(where).toContain('"positions"."deleted_at" is null');
    expect(where).toContain('"positions"."user_id" is not null');
    expect(where).toContain(
      `"positions"."content_check_hash" IS DISTINCT FROM ${PUZZLE_TEXT_HASH_SQL}`
    );
    expect(where).toContain('"positions"."content_check_failed_at" IS NULL OR');
    expect(queue().orderBy).toEqual(['"positions"."created_at" asc', '"positions"."id" asc']);
  });

  it(`takes at most ${TEXT_CHECK_BATCH_SIZE} puzzles per run`, async () => {
    for (let i = 0; i < TEXT_CHECK_BATCH_SIZE + 5; i++) addPuzzle(`c${i}`);
    check.mockResolvedValue({ verdict: 'passed' });

    const report = await checkUncheckedPuzzleTexts();

    expect(queue().limit).toBe(TEXT_CHECK_BATCH_SIZE);
    expect(report.checked).toBe(TEXT_CHECK_BATCH_SIZE);
  });
});

describe('checkPuzzleTextNow', () => {
  it('judges only the puzzle it is given and records the verdict against its hash, as the cron would', async () => {
    const older = addPuzzle('older');
    const row = addPuzzle('written', { title: 'Just created', description: 'Sicilian' });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkPuzzleTextNow('written');

    expect(check.mock.calls).toEqual([['Just created\nSicilian']]);
    expect(row).toMatchObject({
      contentCheckHash: sha256Hex('Just created\nSicilian'),
      contentCheckVerdict: 'passed',
    });
    expect(older.contentCheckVerdict).toBeNull();
  });

  it("reads the puzzle through the cron's queue condition, so a memory problem and a deleted, author-less or already judged puzzle are left alone", async () => {
    addPuzzle('memory', { type: 'memory' });
    addPuzzle('deleted', { deletedAt: new Date() });
    addPuzzle('author-gone', { userId: null });
    const judged = addPuzzle('judged');
    judged.contentCheckHash = sha256Hex(judgedText(judged));
    judged.contentCheckVerdict = 'passed';

    for (const id of ['memory', 'deleted', 'author-gone', 'judged']) await checkPuzzleTextNow(id);

    expect(check).not.toHaveBeenCalled();
    expect(queue().selectWhere).toContain('"positions"."deleted_at" is null');
    expect(queue().selectWhere).toContain('"positions"."content_check_hash" IS DISTINCT FROM');
    expect(queue().selectWhere).toContain('"positions"."id" = $3');
  });

  it('records flagged with the same admin notification as the cron', async () => {
    const row = addPuzzle('c1', { title: 'something rude' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });

    await checkPuzzleTextNow('c1');

    expect(row).toMatchObject({
      contentCheckVerdict: 'flagged',
      contentCheckCategories: ['INSULTS'],
    });
    expect(notifyAdmins.mock.calls.map((call) => call[1])).toEqual([
      { kind: 'puzzle_text_flagged' },
    ]);
  });

  it('marks the puzzle with the failure time when the service fails, leaving it for the cron', async () => {
    const row = addPuzzle('c1');
    check.mockRejectedValue(new Error('timed out'));

    await expect(checkPuzzleTextNow('c1')).resolves.toBeUndefined();

    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
  });

  it('never throws: a database error is reported and nothing is written', async () => {
    const row = addPuzzle('c1');
    queue().selectError = new Error('connection reset');

    await expect(checkPuzzleTextNow('c1')).resolves.toBeUndefined();

    expect(captureError).toHaveBeenCalledWith(
      expect.any(TextCheckFailure),
      '[checkPuzzleTextNow] text check failed'
    );
    expect(check).not.toHaveBeenCalled();
    expect(row.contentCheckVerdict).toBeNull();
  });

  it("reports a failed write without the puzzle's title or description", async () => {
    addPuzzle('c1', { title: 'My secret title', description: 'My secret notes' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });
    notifyAdmins.mockRejectedValue(
      new Error('Failed query: update ... params: c1,My secret title\nMy secret notes')
    );

    await expect(checkPuzzleTextNow('c1')).resolves.toBeUndefined();

    const [reported] = vi.mocked(captureError).mock.calls[0]!;
    expect(reported).toMatchObject({ rowId: 'c1' });
    expect(JSON.stringify(vi.mocked(captureError).mock.calls)).not.toMatch(/My secret/);
    expect((reported as Error).message).not.toMatch(/My secret/);
  });
});
