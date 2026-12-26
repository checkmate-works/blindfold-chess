import * as Sentry from '@sentry/nextjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import {
  TEXT_CHECK_BATCH_SIZE,
  TEXT_CHECK_RETRY_AFTER_HOURS,
  TextCheckFailure,
} from '@/lib/content/text-check-queue';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';

import {
  type FakeCheckedRow,
  type createFakeCheckQueue,
  sha256Hex,
} from './__test-support__/fake-check-queue';
import { checkGameTextNow, checkUncheckedGameTexts } from './check-unchecked-game-texts';

/**
 * The run against an in-memory `games` table (`fake-check-queue.ts`).
 * The back-off, stopping and budget rules are `judgeTextQueue`'s and are
 * covered by the post job's tests.
 */

type GameRow = FakeCheckedRow & {
  authorId: string | null;
  title: string;
  description: string | null;
  status: string;
  deletedAt: Date | null;
};

const RETRY_AFTER_MS = TEXT_CHECK_RETRY_AFTER_HOURS * 60 * 60 * 1000;

const judgedText = (g: GameRow): string => `${g.title}\n${g.description ?? ''}`;
const fake = vi.hoisted(() => ({
  queue: undefined as unknown as ReturnType<typeof createFakeCheckQueue<GameRow>>,
}));
const queue = () => fake.queue;

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@/lib/db', async () => {
  const { createFakeCheckQueue: create } = await import('./__test-support__/fake-check-queue');
  fake.queue = create<GameRow>({
    idColumnSql: '"games"."id"',
    judgedText: (game) => judgedText(game),
    inPopulation: (game) =>
      game.deletedAt === null && game.status === 'public' && game.authorId !== null,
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

function addGame(id: string, overrides: Partial<GameRow> = {}): GameRow {
  const row: GameRow = {
    id,
    authorId: `author-of-${id}`,
    title: `title of ${id}`,
    description: `description of ${id}`,
    status: 'public',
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

const GAME_TEXT_SQL = `("games"."title" || E'\\n' || coalesce("games"."description", ''))`;
const GAME_TEXT_HASH_SQL = `encode(sha256(convert_to(${GAME_TEXT_SQL}, 'UTF8')), 'hex')`;

describe('checkUncheckedGameTexts', () => {
  beforeEach(() => {
    queue().reset();
    check.mockReset();
    notifyAdmins.mockReset();
    vi.mocked(Sentry.captureMessage).mockReset();
  });

  it('ends after the one query when no game is unchecked', async () => {
    const g = addGame('checked');
    g.contentCheckHash = sha256Hex(judgedText(g));
    g.contentCheckVerdict = 'passed';

    expect(await checkUncheckedGameTexts()).toEqual({
      checked: 0,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(queue().selectCalls).toBe(1);
    expect(check).not.toHaveBeenCalled();
  });

  it('judges the title and description as one text, and records passed against its hash and nothing else', async () => {
    const row = addGame('g1', { title: 'My best game', description: 'Ruy Lopez' });
    check.mockResolvedValue({ verdict: 'passed' });

    expect(await checkUncheckedGameTexts()).toEqual({
      checked: 1,
      passed: 1,
      flagged: 0,
      failed: 0,
    });
    expect(check).toHaveBeenCalledWith('My best game\nRuy Lopez');
    expect(row).toMatchObject({
      contentCheckHash: sha256Hex('My best game\nRuy Lopez'),
      contentCheckVerdict: 'passed',
    });
    const set = queue().updateSets[0]!;
    // Only the check columns: recording a verdict changes nothing else on the game.
    expect(Object.keys(set).sort()).toEqual([
      'contentCheckCategories',
      'contentCheckFailedAt',
      'contentCheckHash',
      'contentCheckVerdict',
    ]);
    expect(queue().render(set.contentCheckHash)).toBe(GAME_TEXT_HASH_SQL);
    expect(notifyAdmins).not.toHaveBeenCalled();
  });

  it('judges a game without a description as its title and a newline', async () => {
    addGame('g1', { title: 'Untitled', description: null });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkUncheckedGameTexts();

    expect(check).toHaveBeenCalledWith('Untitled\n');
  });

  it('records flagged without removing the game, notifies the admin inbox, and warns in Sentry with counts only', async () => {
    const row = addGame('g1', { title: 'something rude' });
    addGame('g2');
    check
      .mockResolvedValueOnce({ verdict: 'flagged', categories: ['INSULTS'] })
      .mockResolvedValueOnce({ verdict: 'passed' });

    expect(await checkUncheckedGameTexts()).toEqual({
      checked: 2,
      passed: 1,
      flagged: 1,
      failed: 0,
    });
    expect(row).toMatchObject({
      contentCheckVerdict: 'flagged',
      status: 'public',
      deletedAt: null,
    });
    expect(notifyAdmins.mock.calls.map((call) => call[1])).toEqual([{ kind: 'game_text_flagged' }]);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('game-text-check-flagged', {
      level: 'warning',
      extra: { flagged: 1, checked: 2 },
    });
    expect(JSON.stringify(vi.mocked(Sentry.captureMessage).mock.calls)).not.toMatch(
      /g1|g2|rude|INSULTS|author/
    );
  });

  it('does not write the verdict when the title or description was edited while it was being judged', async () => {
    const row = addGame('g1', { description: 'before' });
    check.mockImplementation(async () => {
      row.description = 'after';
      return { verdict: 'passed' };
    });

    expect(await checkUncheckedGameTexts()).toEqual({
      checked: 1,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(row.contentCheckHash).toBeNull();
    expect(row.contentCheckVerdict).toBeNull();
  });

  it('stores the categories with a flagged verdict, and clears them when the edited text passes', async () => {
    const row = addGame('g1', { title: 'old title' });
    check.mockResolvedValueOnce({ verdict: 'flagged', categories: ['INSULTS', 'HATE'] });
    await checkUncheckedGameTexts();
    expect(row).toMatchObject({
      contentCheckVerdict: 'flagged',
      contentCheckCategories: ['INSULTS', 'HATE'],
    });

    row.title = 'new title';
    check.mockResolvedValueOnce({ verdict: 'passed' });
    await checkUncheckedGameTexts();
    expect(row).toMatchObject({ contentCheckVerdict: 'passed', contentCheckCategories: null });
  });

  it('re-checks a game whose verdict was recorded for an earlier title', async () => {
    const row = addGame('g1', { title: 'old title' });
    row.contentCheckHash = sha256Hex(judgedText(row));
    row.contentCheckVerdict = 'passed';
    row.title = 'new title';
    check.mockResolvedValue({ verdict: 'flagged', categories: ['HATE'] });

    expect(await checkUncheckedGameTexts()).toMatchObject({ checked: 1, flagged: 1 });
    expect(check).toHaveBeenCalledWith(`new title\n${row.description}`);
    expect(row.contentCheckHash).toBe(sha256Hex(judgedText(row)));
  });

  it('marks a game the check failed on with the failure time only, and warns with counts only', async () => {
    const row = addGame('g1');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedGameTexts()).toMatchObject({ checked: 1, failed: 1 });
    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
    expect(Object.keys(queue().updateSets[0]!)).toEqual(['contentCheckFailedAt']);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('game-text-check-cron-failed', {
      level: 'warning',
      extra: { failed: 1, checked: 1 },
    });
  });

  it('clears the failure mark when it writes a verdict', async () => {
    const row = addGame('g1', {
      contentCheckFailedAt: new Date(Date.now() - RETRY_AFTER_MS - 60_000),
    });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkUncheckedGameTexts();

    expect(row.contentCheckFailedAt).toBeNull();
    expect(row.contentCheckVerdict).toBe('passed');
  });

  it('queues public, live games with an author whose verdict is not for the current text, oldest first', async () => {
    await checkUncheckedGameTexts();

    // `publiclyVisible()`: an unlisted or deleted game is not judged.
    expect(queue().selectWhere).toContain('"games"."deleted_at" is null');
    expect(queue().selectWhere).toContain('"games"."status" = $1');
    // An account-less game is never shown in the app, so it is not judged.
    expect(queue().selectWhere).toContain('"games"."author_id" is not null');
    expect(queue().selectWhere).toContain(
      `"games"."content_check_hash" IS DISTINCT FROM ${GAME_TEXT_HASH_SQL}`
    );
    expect(queue().selectWhere).toContain(
      '("games"."content_check_failed_at" IS NULL OR "games"."content_check_failed_at" < now() - make_interval(hours => $2))'
    );
    expect(queue().orderBy).toEqual(['"games"."created_at" asc', '"games"."id" asc']);
  });

  it(`takes at most ${TEXT_CHECK_BATCH_SIZE} games per run`, async () => {
    for (let i = 0; i < TEXT_CHECK_BATCH_SIZE + 5; i++) addGame(`g${i}`);
    check.mockResolvedValue({ verdict: 'passed' });

    const report = await checkUncheckedGameTexts();

    expect(queue().limit).toBe(TEXT_CHECK_BATCH_SIZE);
    expect(report.checked).toBe(TEXT_CHECK_BATCH_SIZE);
  });
});

describe('checkGameTextNow', () => {
  beforeEach(() => {
    queue().reset();
    check.mockReset();
    notifyAdmins.mockReset();
    vi.mocked(captureError).mockReset();
    vi.mocked(Sentry.captureMessage).mockReset();
  });

  it('judges only the game it is given and records the verdict against its hash, as the cron would', async () => {
    addGame('older');
    const row = addGame('written', { title: 'Just published', description: 'Sicilian' });
    check.mockResolvedValue({ verdict: 'passed' });

    await checkGameTextNow('written');

    expect(check.mock.calls).toEqual([['Just published\nSicilian']]);
    expect(row).toMatchObject({
      contentCheckHash: sha256Hex('Just published\nSicilian'),
      contentCheckVerdict: 'passed',
    });
    expect(queue().rows[0]!.contentCheckVerdict).toBeNull();
  });

  it("reads the game through the cron's queue condition, so a deleted, non-public, account-less or already judged game is left alone", async () => {
    addGame('deleted', { deletedAt: new Date() });
    addGame('unlisted', { status: 'private' });
    addGame('anonymous', { authorId: null });
    const judged = addGame('judged');
    judged.contentCheckHash = sha256Hex(judgedText(judged));
    judged.contentCheckVerdict = 'passed';

    for (const id of ['deleted', 'unlisted', 'anonymous', 'judged']) await checkGameTextNow(id);

    expect(check).not.toHaveBeenCalled();
    expect(queue().selectWhere).toContain('"games"."deleted_at" is null');
    expect(queue().selectWhere).toContain('"games"."author_id" is not null');
    expect(queue().selectWhere).toContain(`"games"."content_check_hash" IS DISTINCT FROM`);
    expect(queue().selectWhere).toContain('"games"."id" = $3');
  });

  it('records flagged with the same admin notification as the cron', async () => {
    addGame('g1', { title: 'something rude' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });

    await checkGameTextNow('g1');

    expect(queue().rows[0]).toMatchObject({
      contentCheckVerdict: 'flagged',
      contentCheckCategories: ['INSULTS'],
    });
    expect(notifyAdmins.mock.calls.map((call) => call[1])).toEqual([{ kind: 'game_text_flagged' }]);
  });

  it('marks the game with the failure time when the service fails, leaving it for the cron', async () => {
    const row = addGame('g1');
    check.mockRejectedValue(new Error('timed out'));

    await expect(checkGameTextNow('g1')).resolves.toBeUndefined();

    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
  });

  it('never throws: a database error is reported and nothing is written', async () => {
    const row = addGame('g1');
    queue().selectError = new Error('connection reset');

    await expect(checkGameTextNow('g1')).resolves.toBeUndefined();

    expect(captureError).toHaveBeenCalledWith(
      expect.any(TextCheckFailure),
      '[checkGameTextNow] text check failed'
    );
    expect(check).not.toHaveBeenCalled();
    expect(row.contentCheckVerdict).toBeNull();
  });

  it("reports a failed write without the game's title or description", async () => {
    addGame('g1', { title: 'My secret title', description: 'My secret notes' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });
    notifyAdmins.mockRejectedValue(
      new Error('Failed query: update ... params: g1,My secret title\nMy secret notes')
    );

    await expect(checkGameTextNow('g1')).resolves.toBeUndefined();

    const [reported] = vi.mocked(captureError).mock.calls[0]!;
    expect(reported).toMatchObject({ rowId: 'g1' });
    expect(JSON.stringify(vi.mocked(captureError).mock.calls)).not.toMatch(/My secret/);
    expect((reported as Error).message).not.toMatch(/My secret/);
  });
});
