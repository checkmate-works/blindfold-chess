import * as Sentry from '@sentry/nextjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import { TEXT_CHECK_BATCH_SIZE, TextCheckFailure } from '@/lib/content/text-check-queue';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';

import {
  type FakeCheckedRow,
  type createFakeCheckQueue,
  sha256Hex,
} from './__test-support__/fake-check-queue';
import {
  checkChunkTextNow,
  checkChunkTextOfEditRequestNow,
  checkUncheckedChunkTexts,
} from './check-unchecked-chunk-texts';

/**
 * The run against an in-memory `chunks` table (`fake-check-queue.ts`). The
 * back-off, stopping and budget rules are `judgeTextQueue`'s and are covered
 * by the post job's tests.
 */

type ChunkRow = FakeCheckedRow & {
  userId: string | null;
  title: string;
  description: string | null;
  status: 'draft' | 'published';
  deletedAt: Date | null;
};

const judgedText = (chunk: ChunkRow): string => `${chunk.title}\n${chunk.description ?? ''}`;

/** Which chunk each edit request belongs to, for the narrowing by request id. */
const CHUNK_OF_REQUEST: Record<string, string> = { 'request-1': 'accepted-into' };

const fake = vi.hoisted(() => ({
  queue: undefined as unknown as ReturnType<typeof createFakeCheckQueue<ChunkRow>>,
}));
const queue = () => fake.queue;

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@/lib/db', async () => {
  const { createFakeCheckQueue: create } = await import('./__test-support__/fake-check-queue');
  fake.queue = create<ChunkRow>({
    idColumnSql: '"chunks"."id"',
    judgedText: (chunk) => judgedText(chunk),
    inPopulation: (chunk) => chunk.deletedAt === null && chunk.userId !== null,
    narrowing: ({ sql, params }) => {
      const marker = '"chunk_edit_requests"."id" = $';
      const at = sql.indexOf(marker);
      if (at === -1) return undefined;
      const requestId = params[Number.parseInt(sql.slice(at + marker.length), 10) - 1] as string;
      return (chunk) => chunk.id === CHUNK_OF_REQUEST[requestId];
    },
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

function addChunk(id: string, overrides: Partial<ChunkRow> = {}): ChunkRow {
  const row: ChunkRow = {
    id,
    userId: `author-of-${id}`,
    title: `title of ${id}`,
    description: `description of ${id}`,
    status: 'draft',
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

const CHUNK_TEXT_SQL = `("chunks"."title" || E'\\n' || coalesce("chunks"."description", ''))`;
const CHUNK_TEXT_HASH_SQL = `encode(sha256(convert_to(${CHUNK_TEXT_SQL}, 'UTF8')), 'hex')`;

beforeEach(() => {
  queue().reset();
  check.mockReset();
  notifyAdmins.mockReset();
  vi.mocked(captureError).mockReset();
  vi.mocked(Sentry.captureMessage).mockReset();
});

describe('checkUncheckedChunkTexts', () => {
  it('ends after the one query when no chunk is unchecked', async () => {
    const chunk = addChunk('checked');
    chunk.contentCheckHash = sha256Hex(judgedText(chunk));
    chunk.contentCheckVerdict = 'passed';

    expect(await checkUncheckedChunkTexts()).toEqual({
      checked: 0,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(queue().selectCalls).toBe(1);
    expect(check).not.toHaveBeenCalled();
  });

  it('judges the title and description as one text, and records passed against its hash without touching updated_at', async () => {
    const row = addChunk('c1', { title: 'Greek gift', description: 'Bxh7+ and Ng5+' });
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedChunkTexts()).toEqual({
      checked: 1,
      passed: 1,
      flagged: 0,
      failed: 0,
    });
    expect(check).toHaveBeenCalledWith('Greek gift\nBxh7+ and Ng5+');
    expect(row).toMatchObject({
      contentCheckHash: sha256Hex('Greek gift\nBxh7+ and Ng5+'),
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
    expect(queue().render(set.contentCheckHash)).toBe(CHUNK_TEXT_HASH_SQL);
    expect(queue().render(set.updatedAt)).toBe('"chunks"."updated_at"');
    expect(notifyAdmins).not.toHaveBeenCalled();
  });

  it('judges a chunk without a description as its title and a newline', async () => {
    addChunk('c1', { title: 'Untitled', description: null });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkUncheckedChunkTexts();

    expect(check).toHaveBeenCalledWith('Untitled\n');
  });

  it('records flagged without removing the chunk, notifies the admin inbox, and warns in Sentry with counts only', async () => {
    const row = addChunk('c1', { title: 'something rude' });
    addChunk('c2');
    check
      .mockResolvedValueOnce({ verdict: 'flagged', categories: ['INSULTS'] })
      .mockResolvedValueOnce({ verdict: 'passed' });

    expect(await checkUncheckedChunkTexts()).toEqual({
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
      { kind: 'chunk_text_flagged' },
    ]);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('chunk-text-check-flagged', {
      level: 'warning',
      extra: { flagged: 1, checked: 2 },
    });
    expect(JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls)).not.toMatch(
      /c1|c2|rude|INSULTS|author/
    );
  });

  it('does not write the verdict when the title or description was edited while it was being judged', async () => {
    const row = addChunk('c1', { description: 'before' });
    check.mockImplementation(async () => {
      row.description = 'after';
      return { verdict: 'passed' };
    });

    expect(await checkUncheckedChunkTexts()).toMatchObject({ checked: 1, passed: 0 });
    expect(row.contentCheckHash).toBeNull();
    expect(row.contentCheckVerdict).toBeNull();
  });

  it('re-checks a chunk whose verdict was recorded for an earlier title, and clears the old categories when it passes', async () => {
    const row = addChunk('c1', { title: 'old title' });
    check.mockResolvedValueOnce({ verdict: 'flagged', categories: ['HATE'] });
    await checkUncheckedChunkTexts();
    expect(row.contentCheckCategories).toEqual(['HATE']);

    row.title = 'new title';
    check.mockResolvedValueOnce({ verdict: 'passed' });
    expect(await checkUncheckedChunkTexts()).toMatchObject({ checked: 1, passed: 1 });

    expect(check).toHaveBeenLastCalledWith(`new title\n${row.description}`);
    expect(row).toMatchObject({
      contentCheckHash: sha256Hex(judgedText(row)),
      contentCheckVerdict: 'passed',
      contentCheckCategories: null,
    });
  });

  it('marks a chunk the check failed on with the failure time, leaves updated_at alone, and warns with counts only', async () => {
    const row = addChunk('c1');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedChunkTexts()).toMatchObject({ checked: 1, failed: 1 });
    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
    const set = queue().updateSets[0]!;
    expect(Object.keys(set).sort()).toEqual(['contentCheckFailedAt', 'updatedAt']);
    expect(queue().render(set.updatedAt)).toBe('"chunks"."updated_at"');
    expect(Sentry.captureMessage).toHaveBeenCalledWith('chunk-text-check-cron-failed', {
      level: 'warning',
      extra: { failed: 1, checked: 1 },
    });
  });

  it('queues live chunks with an author, drafts included, whose verdict is not for the current text, oldest first', async () => {
    addChunk('draft', { status: 'draft' });
    addChunk('published', { status: 'published' });
    addChunk('deleted', { deletedAt: new Date() });
    addChunk('author-gone', { userId: null });
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedChunkTexts()).toMatchObject({ checked: 2 });

    const where = queue().selectWhere;
    expect(where).toContain('"chunks"."deleted_at" is null');
    expect(where).toContain('"chunks"."user_id" is not null');
    // A draft is listed publicly like a published chunk, so status is no condition.
    expect(where).not.toContain('"chunks"."status"');
    expect(where).toContain(
      `"chunks"."content_check_hash" IS DISTINCT FROM ${CHUNK_TEXT_HASH_SQL}`
    );
    expect(where).toContain(
      '("chunks"."content_check_failed_at" IS NULL OR "chunks"."content_check_failed_at" < now() - make_interval(hours => $1))'
    );
    expect(queue().orderBy).toEqual(['"chunks"."created_at" asc', '"chunks"."id" asc']);
  });

  it(`takes at most ${TEXT_CHECK_BATCH_SIZE} chunks per run`, async () => {
    for (let i = 0; i < TEXT_CHECK_BATCH_SIZE + 5; i++) addChunk(`c${i}`);
    check.mockResolvedValue({ verdict: 'passed' });

    const report = await checkUncheckedChunkTexts();

    expect(queue().limit).toBe(TEXT_CHECK_BATCH_SIZE);
    expect(report.checked).toBe(TEXT_CHECK_BATCH_SIZE);
  });
});

describe('checkChunkTextNow', () => {
  it('judges only the chunk it is given and records the verdict against its hash, as the cron would', async () => {
    const older = addChunk('older');
    const row = addChunk('written', { title: 'Just created', description: 'Sicilian' });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkChunkTextNow('written');

    expect(check.mock.calls).toEqual([['Just created\nSicilian']]);
    expect(row).toMatchObject({
      contentCheckHash: sha256Hex('Just created\nSicilian'),
      contentCheckVerdict: 'passed',
    });
    expect(older.contentCheckVerdict).toBeNull();
  });

  it("reads the chunk through the cron's queue condition, so a deleted, author-less or already judged chunk is left alone", async () => {
    addChunk('deleted', { deletedAt: new Date() });
    addChunk('author-gone', { userId: null });
    const judged = addChunk('judged');
    judged.contentCheckHash = sha256Hex(judgedText(judged));
    judged.contentCheckVerdict = 'passed';

    for (const id of ['deleted', 'author-gone', 'judged']) await checkChunkTextNow(id);

    expect(check).not.toHaveBeenCalled();
    expect(queue().selectWhere).toContain('"chunks"."deleted_at" is null');
    expect(queue().selectWhere).toContain('"chunks"."content_check_hash" IS DISTINCT FROM');
    expect(queue().selectWhere).toContain('"chunks"."id" = $2');
  });

  it('records flagged with the same admin notification as the cron', async () => {
    const row = addChunk('c1', { title: 'something rude' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });

    await checkChunkTextNow('c1');

    expect(row).toMatchObject({
      contentCheckVerdict: 'flagged',
      contentCheckCategories: ['INSULTS'],
    });
    expect(notifyAdmins.mock.calls.map((call) => call[1])).toEqual([
      { kind: 'chunk_text_flagged' },
    ]);
  });

  it('marks the chunk with the failure time when the service fails, leaving it for the cron', async () => {
    const row = addChunk('c1');
    check.mockRejectedValue(new Error('timed out'));

    await expect(checkChunkTextNow('c1')).resolves.toBeUndefined();

    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
  });

  it('never throws: a database error is reported and nothing is written', async () => {
    const row = addChunk('c1');
    queue().selectError = new Error('connection reset');

    await expect(checkChunkTextNow('c1')).resolves.toBeUndefined();

    expect(captureError).toHaveBeenCalledWith(
      expect.any(TextCheckFailure),
      '[checkChunkTextNow] text check failed'
    );
    expect(check).not.toHaveBeenCalled();
    expect(row.contentCheckVerdict).toBeNull();
  });

  it("reports a failed write without the chunk's title or description", async () => {
    addChunk('c1', { title: 'My secret title', description: 'My secret notes' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });
    notifyAdmins.mockRejectedValue(
      new Error('Failed query: update ... params: c1,My secret title\nMy secret notes')
    );

    await expect(checkChunkTextNow('c1')).resolves.toBeUndefined();

    const [reported] = vi.mocked(captureError).mock.calls[0]!;
    expect(reported).toMatchObject({ rowId: 'c1' });
    expect(JSON.stringify(vi.mocked(captureError).mock.calls)).not.toMatch(/My secret/);
    expect((reported as Error).message).not.toMatch(/My secret/);
  });
});

describe('checkChunkTextOfEditRequestNow', () => {
  it('judges the chunk the request belongs to, found inside the queue query, and no other', async () => {
    const other = addChunk('other');
    const row = addChunk('accepted-into', { title: 'Accepted title', description: null });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkChunkTextOfEditRequestNow('request-1');

    expect(check.mock.calls).toEqual([['Accepted title\n']]);
    expect(row.contentCheckVerdict).toBe('passed');
    expect(other.contentCheckVerdict).toBeNull();
    expect(queue().selectWhere).toContain(
      '"chunks"."id" = (select "chunk_edit_requests"."chunk_id" from "chunk_edit_requests" where "chunk_edit_requests"."id" = $2)'
    );
    // Still the cron's queue: population, unjudged text and back-off.
    expect(queue().selectWhere).toContain('"chunks"."deleted_at" is null');
    expect(queue().selectWhere).toContain('"chunks"."content_check_hash" IS DISTINCT FROM');
  });

  it('judges nothing for a request that does not exist', async () => {
    addChunk('accepted-into');

    await checkChunkTextOfEditRequestNow('no-such-request');

    expect(check).not.toHaveBeenCalled();
  });

  it('never throws: a database error is reported and nothing is written', async () => {
    addChunk('accepted-into');
    queue().selectError = new Error('connection reset');

    await expect(checkChunkTextOfEditRequestNow('request-1')).resolves.toBeUndefined();

    expect(captureError).toHaveBeenCalledWith(
      expect.any(TextCheckFailure),
      '[checkChunkTextOfEditRequestNow] text check failed'
    );
    expect(check).not.toHaveBeenCalled();
  });
});
