import * as Sentry from '@sentry/nextjs';
import { type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { checkText } from '@/lib/content/text-check';
import {
  TEXT_CHECK_BATCH_SIZE,
  TEXT_CHECK_RETRY_AFTER_HOURS,
  TextCheckFailure,
} from '@/lib/content/text-check-queue';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';

import { checkGameTextNow, checkUncheckedGameTexts } from './check-unchecked-game-texts';

/**
 * The run against an in-memory `games` table. The fake select applies the
 * queue's condition in JS (a public, live game with an author whose recorded
 * hash is not the SHA-256 of its title and description, and that has not
 * failed within the back-off, narrowed to one id when the predicate names
 * one) and records the real Drizzle predicate, which
 * the queue test asserts on; the fake UPDATE applies only when both the id
 * and the judged text it binds match the row. The back-off, stopping and
 * budget rules are `judgeTextQueue`'s and are covered by the post job's
 * tests; what Postgres does with the hash by the `.db.test.ts` beside this
 * file.
 */

type GameRow = {
  id: string;
  authorId: string | null;
  title: string;
  description: string | null;
  status: string;
  deletedAt: Date | null;
  contentCheckHash: string | null;
  contentCheckVerdict: string | null;
  contentCheckCategories: string[] | null;
  contentCheckFailedAt: Date | null;
};

const RETRY_AFTER_MS = TEXT_CHECK_RETRY_AFTER_HOURS * 60 * 60 * 1000;
/** The queue predicate binds `status` and the back-off hours before the one-row id narrowing. */
const QUEUE_PARAM_COUNT = 2;

const judgedText = (g: GameRow): string => `${g.title}\n${g.description ?? ''}`;
const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

const state: {
  games: GameRow[];
  selectCalls: number;
  selectWhere: string;
  selectError: Error | null;
  orderBy: string[];
  limit: number | undefined;
  updateSets: Record<string, unknown>[];
} = {
  games: [],
  selectCalls: 0,
  selectWhere: '',
  selectError: null,
  orderBy: [],
  limit: undefined,
  updateSets: [],
};

const dialect = new PgDialect();

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@/lib/db', async () => {
  const fakeDb = {
    transaction: <T>(run: (tx: unknown) => Promise<T>): Promise<T> => run(fakeDb),
    select: () => ({
      from: () => ({
        where: (predicate: SQL) => {
          const query = dialect.sqlToQuery(predicate);
          state.selectWhere = query.sql;
          const onlyId = query.sql.includes(`"games"."id" = $${QUEUE_PARAM_COUNT + 1}`)
            ? query.params[QUEUE_PARAM_COUNT]
            : undefined;
          return {
            orderBy: (...columns: SQL[]) => {
              state.orderBy = columns.map((c) => dialect.sqlToQuery(c).sql);
              return {
                limit: (n: number) => {
                  state.selectCalls++;
                  state.limit = n;
                  if (state.selectError) return Promise.reject(state.selectError);
                  return Promise.resolve(
                    state.games
                      .filter(
                        (g) =>
                          (onlyId === undefined || g.id === onlyId) &&
                          g.deletedAt === null &&
                          g.status === 'public' &&
                          g.authorId !== null &&
                          g.contentCheckHash !== sha256(judgedText(g)) &&
                          (g.contentCheckFailedAt === null ||
                            g.contentCheckFailedAt.getTime() < Date.now() - RETRY_AFTER_MS)
                      )
                      .slice(0, n)
                      .map((g) => ({ id: g.id, text: judgedText(g) }))
                  );
                },
              };
            },
          };
        },
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: (predicate: SQL) => {
          state.updateSets.push(values);
          const { params } = dialect.sqlToQuery(predicate);
          const [id, text] = params;
          const hit = state.games.filter((g) => g.id === id && judgedText(g) === text);
          for (const g of hit) {
            if ('contentCheckVerdict' in values) {
              g.contentCheckHash = sha256(judgedText(g));
              g.contentCheckVerdict = values.contentCheckVerdict as string;
              g.contentCheckCategories = values.contentCheckCategories as string[] | null;
            }
            if ('contentCheckFailedAt' in values) {
              g.contentCheckFailedAt = values.contentCheckFailedAt === null ? null : new Date();
            }
          }
          return Object.assign(Promise.resolve(), {
            returning: () => Promise.resolve(hit.map((g) => ({ id: g.id }))),
          });
        },
      }),
    }),
  };
  return { ...(await actualDbSchema()), db: fakeDb };
});

vi.mock('@/lib/content/text-check', () => ({
  checkText: vi.fn(),
  TextCheckBudgetExhaustedError: class TextCheckBudgetExhaustedError extends Error {},
}));
vi.mock('@/lib/sentry/capture-error', () => ({ captureError: vi.fn() }));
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
  state.games.push(row);
  return row;
}

const GAME_TEXT_SQL = `("games"."title" || E'\\n' || coalesce("games"."description", ''))`;
const GAME_TEXT_HASH_SQL = `encode(sha256(convert_to(${GAME_TEXT_SQL}, 'UTF8')), 'hex')`;

describe('checkUncheckedGameTexts', () => {
  beforeEach(() => {
    state.games = [];
    state.selectCalls = 0;
    state.selectWhere = '';
    state.selectError = null;
    state.orderBy = [];
    state.limit = undefined;
    state.updateSets = [];
    check.mockReset();
    notifyAdmins.mockReset();
    vi.mocked(Sentry.captureMessage).mockReset();
  });

  it('ends after the one query when no game is unchecked', async () => {
    const g = addGame('checked');
    g.contentCheckHash = sha256(judgedText(g));
    g.contentCheckVerdict = 'passed';

    expect(await checkUncheckedGameTexts()).toEqual({
      checked: 0,
      passed: 0,
      flagged: 0,
      failed: 0,
    });
    expect(state.selectCalls).toBe(1);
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
      contentCheckHash: sha256('My best game\nRuy Lopez'),
      contentCheckVerdict: 'passed',
    });
    const set = state.updateSets[0]!;
    // Only the check columns: recording a verdict changes nothing else on the game.
    expect(Object.keys(set).sort()).toEqual([
      'contentCheckCategories',
      'contentCheckFailedAt',
      'contentCheckHash',
      'contentCheckVerdict',
    ]);
    expect(dialect.sqlToQuery(set.contentCheckHash as SQL).sql).toBe(GAME_TEXT_HASH_SQL);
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
    row.contentCheckHash = sha256(judgedText(row));
    row.contentCheckVerdict = 'passed';
    row.title = 'new title';
    check.mockResolvedValue({ verdict: 'flagged', categories: ['HATE'] });

    expect(await checkUncheckedGameTexts()).toMatchObject({ checked: 1, flagged: 1 });
    expect(check).toHaveBeenCalledWith(`new title\n${row.description}`);
    expect(row.contentCheckHash).toBe(sha256(judgedText(row)));
  });

  it('marks a game the check failed on with the failure time only, and warns with counts only', async () => {
    const row = addGame('g1');
    check.mockRejectedValue(new Error('input rejected'));

    expect(await checkUncheckedGameTexts()).toMatchObject({ checked: 1, failed: 1 });
    expect(row.contentCheckFailedAt).toBeInstanceOf(Date);
    expect(row.contentCheckVerdict).toBeNull();
    expect(Object.keys(state.updateSets[0]!)).toEqual(['contentCheckFailedAt']);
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
    expect(state.selectWhere).toContain('"games"."deleted_at" is null');
    expect(state.selectWhere).toContain('"games"."status" = $1');
    // An account-less game is never shown in the app, so it is not judged.
    expect(state.selectWhere).toContain('"games"."author_id" is not null');
    expect(state.selectWhere).toContain(
      `"games"."content_check_hash" IS DISTINCT FROM ${GAME_TEXT_HASH_SQL}`
    );
    expect(state.selectWhere).toContain(
      '("games"."content_check_failed_at" IS NULL OR "games"."content_check_failed_at" < now() - make_interval(hours => $2))'
    );
    expect(state.orderBy).toEqual(['"games"."created_at" asc', '"games"."id" asc']);
  });

  it(`takes at most ${TEXT_CHECK_BATCH_SIZE} games per run`, async () => {
    for (let i = 0; i < TEXT_CHECK_BATCH_SIZE + 5; i++) addGame(`g${i}`);
    check.mockResolvedValue({ verdict: 'passed' });

    const report = await checkUncheckedGameTexts();

    expect(state.limit).toBe(TEXT_CHECK_BATCH_SIZE);
    expect(report.checked).toBe(TEXT_CHECK_BATCH_SIZE);
  });
});

describe('checkGameTextNow', () => {
  beforeEach(() => {
    state.games = [];
    state.selectCalls = 0;
    state.selectWhere = '';
    state.selectError = null;
    state.updateSets = [];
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
      contentCheckHash: sha256('Just published\nSicilian'),
      contentCheckVerdict: 'passed',
    });
    expect(state.games[0]!.contentCheckVerdict).toBeNull();
  });

  it("reads the game through the cron's queue condition, so a deleted, non-public, account-less or already judged game is left alone", async () => {
    addGame('deleted', { deletedAt: new Date() });
    addGame('unlisted', { status: 'private' });
    addGame('anonymous', { authorId: null });
    const judged = addGame('judged');
    judged.contentCheckHash = sha256(judgedText(judged));
    judged.contentCheckVerdict = 'passed';

    for (const id of ['deleted', 'unlisted', 'anonymous', 'judged']) await checkGameTextNow(id);

    expect(check).not.toHaveBeenCalled();
    expect(state.selectWhere).toContain('"games"."deleted_at" is null');
    expect(state.selectWhere).toContain('"games"."author_id" is not null');
    expect(state.selectWhere).toContain(`"games"."content_check_hash" IS DISTINCT FROM`);
    expect(state.selectWhere).toContain('"games"."id" = $3');
  });

  it('records flagged with the same admin notification as the cron', async () => {
    addGame('g1', { title: 'something rude' });
    check.mockResolvedValue({ verdict: 'flagged', categories: ['INSULTS'] });

    await checkGameTextNow('g1');

    expect(state.games[0]).toMatchObject({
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
    state.selectError = new Error('connection reset');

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
