import {
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_DRAFT_MAX_TAG_IDS,
  POSITION_TITLE_MAX_LENGTH,
  PUZZLE_NOTE_MAX_LENGTH,
} from '@blindfold-chess/features/position-draft';
import { MAX_SOLUTION_MOVES } from '@blindfold-chess/features/puzzle';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { positionChunks, positionThemes, positions, puzzleSolutions } from '@/lib/db/schema';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';

import {
  type ValidProblemWrite,
  deleteMobileProblem,
  readProblemEditSource,
  readProblemUpdateRequest,
  toProblemRefusal,
  updateMobileProblem,
} from './problem-writes';

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  remove: vi.fn(),
  replaceSolution: vi.fn(),
  filterLive: vi.fn(),
  rows: new Map<unknown, unknown[]>(),
  wheres: new Map<unknown, unknown>(),
}));
vi.mock('@/lib/positions/user-position-mutations', () => ({
  updatePositionEntryForUser: mocks.update,
  deletePositionEntryForUser: mocks.remove,
}));
vi.mock('@/lib/positions/puzzle-solution-writes', () => ({
  replacePuzzleSolution: mocks.replaceSolution,
}));
vi.mock('@/lib/positions/tag-validation', () => ({ filterLiveTagIds: mocks.filterLive }));
vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: () => ({
      from: (table: unknown) => ({
        where: (condition: unknown) => {
          mocks.wheres.set(table, condition);
          const rows = mocks.rows.get(table) ?? [];
          return Object.assign(Promise.resolve(rows), {
            limit: async (count: number) => rows.slice(0, count),
          });
        },
      }),
    }),
  },
}));

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROBLEM_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const LIVE_THEME = '11111111-1111-4111-8111-111111111111';
const DEAD_THEME = '22222222-2222-4222-8222-222222222222';
const LIVE_CHUNK = '33333333-3333-4333-8333-333333333333';
const DEAD_CHUNK = '44444444-4444-4444-8444-444444444444';
const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';

const body = {
  fen: ` ${FEN} `,
  title: ' Knights out ',
  description: '  ',
  solution: [
    { san: 'Nc3', note: ' develops ' },
    { san: 'Nf6', note: '' },
  ],
};

beforeEach(() => {
  mocks.rows.clear();
  mocks.wheres.clear();
  mocks.update.mockReset().mockResolvedValue({ success: true });
  mocks.remove.mockReset().mockResolvedValue({ success: true });
  mocks.replaceSolution.mockReset();
  mocks.filterLive
    .mockReset()
    .mockImplementation(async (ids: { themeIds: string[]; chunkIds: string[] }) => ({
      themeIds: ids.themeIds.filter((id) => id !== DEAD_THEME),
      chunkIds: ids.chunkIds.filter((id) => id !== DEAD_CHUNK),
    }));
});

describe('readProblemEditSource', () => {
  const row = { id: PROBLEM_ID, fen: FEN, title: 'Knights out', description: null };

  it('answers the puzzle with its first line, an absent note or description as an empty string', async () => {
    mocks.rows.set(positions, [row]);
    mocks.rows.set(puzzleSolutions, [
      {
        solutionMoves: [
          { san: 'Nc3', note: 'develops' },
          { san: 'Nf6', note: null },
        ],
      },
      { solutionMoves: [{ san: 'Bb5', note: null }] },
    ]);

    expect(await readProblemEditSource(USER_ID, 'puzzle', PROBLEM_ID)).toEqual({
      id: PROBLEM_ID,
      fen: FEN,
      title: 'Knights out',
      description: '',
      solution: [
        { san: 'Nc3', note: 'develops' },
        { san: 'Nf6', note: '' },
      ],
      themeIds: [],
      chunkIds: [],
    });
  });

  it('answers only the tags that can still be attached', async () => {
    mocks.rows.set(positions, [row]);
    mocks.rows.set(positionThemes, [{ id: LIVE_THEME }, { id: DEAD_THEME }]);
    mocks.rows.set(positionChunks, [{ id: DEAD_CHUNK }, { id: LIVE_CHUNK }]);

    expect(await readProblemEditSource(USER_ID, 'puzzle', PROBLEM_ID)).toMatchObject({
      themeIds: [LIVE_THEME],
      chunkIds: [LIVE_CHUNK],
    });
  });

  it('answers a puzzle without a stored solution, and a position-memory problem, with no moves', async () => {
    mocks.rows.set(positions, [row]);
    expect(await readProblemEditSource(USER_ID, 'puzzle', PROBLEM_ID)).toMatchObject({
      solution: [],
    });

    mocks.wheres.clear();
    expect(await readProblemEditSource(USER_ID, 'memory', PROBLEM_ID)).toMatchObject({
      solution: [],
    });
    expect(mocks.wheres.has(puzzleSolutions)).toBe(false);
  });

  it("looks only among the member's own live problems of the kind, and answers null outside them", async () => {
    expect(await readProblemEditSource(USER_ID, 'memory', PROBLEM_ID)).toBeNull();

    const { sql, params } = new PgDialect().sqlToQuery(mocks.wheres.get(positions) as SQL);
    expect(sql).toBe(
      '("positions"."id" = $1 and "positions"."type" = $2 and "positions"."user_id" = $3 and "positions"."deleted_at" is null)'
    );
    expect(params).toEqual([PROBLEM_ID, 'memory', USER_ID]);
  });

  it('answers null for an id that is not a UUID, asking the database nothing', async () => {
    expect(await readProblemEditSource(USER_ID, 'puzzle', 'mine')).toBeNull();
    expect(mocks.wheres.size).toBe(0);
  });
});

describe('readProblemUpdateRequest', () => {
  it('trims the text, and leaves tags that were not sent undefined', () => {
    expect(readProblemUpdateRequest(body, 'puzzle')).toEqual({
      fen: FEN,
      title: 'Knights out',
      description: '',
      solution: [
        { san: 'Nc3', note: 'develops' },
        { san: 'Nf6', note: null },
      ],
      themeIds: undefined,
      chunkIds: undefined,
    });
  });

  it('keeps an empty tag list, which removes every tag', () => {
    expect(
      readProblemUpdateRequest({ ...body, themeIds: [], chunkIds: [LIVE_CHUNK] }, 'puzzle')
    ).toMatchObject({ themeIds: [], chunkIds: [LIVE_CHUNK] });
  });

  it('does not read a solution sent for a position-memory problem', () => {
    expect(readProblemUpdateRequest({ ...body, solution: 'e4' }, 'memory')).toMatchObject({
      title: 'Knights out',
      solution: [],
    });
  });

  it.each([
    ['titleRequired', { title: '  ' }],
    ['titleTooLong', { title: 'x'.repeat(POSITION_TITLE_MAX_LENGTH + 1) }],
    ['descriptionTooLong', { description: 'x'.repeat(POSITION_DESCRIPTION_MAX_LENGTH + 1) }],
    ['positionInvalid', { fen: '' }],
    ['positionInvalid', { fen: 'not-a-fen' }],
    ['solutionRequired', { solution: [] }],
    ['solutionInvalid', { solution: [{ san: 'Ke7', note: '' }] }],
    [
      'solutionInvalid',
      { solution: [{ san: 'Nc3', note: 'x'.repeat(PUZZLE_NOTE_MAX_LENGTH + 1) }] },
    ],
    [
      'solutionInvalid',
      {
        // Legal throughout, so only the number of moves is wrong.
        solution: Array.from({ length: MAX_SOLUTION_MOVES + 1 }, (_, i) => ({
          san: ['Ng1', 'Nb8', 'Nf3', 'Nc6'][i % 4],
          note: '',
        })),
      },
    ],
  ])('refuses what the form can get wrong as %s', (error, change) => {
    expect(readProblemUpdateRequest({ ...body, ...change }, 'puzzle')).toEqual({
      error,
      status: 422,
    });
  });

  it.each([
    ['no body', undefined],
    ['an array', []],
    ['a position that is not text', { ...body, fen: 1 }],
    ['a title that is not text', { ...body, title: null }],
    ['no description', { ...body, description: undefined }],
    ['a puzzle without a solution', { ...body, solution: undefined }],
    ['a move without a note', { ...body, solution: [{ san: 'Nc3' }] }],
    ['a move that is not an object', { ...body, solution: ['Nc3'] }],
    ['tags that are not a list', { ...body, themeIds: LIVE_THEME }],
    ['a tag that is not text', { ...body, chunkIds: [1] }],
    [
      'too many tags',
      { ...body, themeIds: Array.from({ length: POSITION_DRAFT_MAX_TAG_IDS + 1 }, () => 'x') },
    ],
  ])('refuses a body of the wrong shape: %s', (_name, input) => {
    expect(readProblemUpdateRequest(input, 'puzzle')).toEqual({
      error: 'invalidInput',
      status: 400,
    });
  });
});

describe('updateMobileProblem', () => {
  const write = readProblemUpdateRequest(body, 'puzzle') as ValidProblemWrite;

  it('hands undefined to the core for the tags that were not sent, so they stay as they are', async () => {
    expect(await updateMobileProblem(USER_ID, 'puzzle', PROBLEM_ID, write)).toEqual({
      id: PROBLEM_ID,
    });
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        userId: USER_ID,
        kind: 'puzzle',
        data: {
          id: PROBLEM_ID,
          fen: FEN,
          title: 'Knights out',
          description: '',
          themeIds: undefined,
          chunkIds: undefined,
        },
      })
    );
  });

  it('drops a sent tag that can no longer be attached and saves with the rest', async () => {
    await updateMobileProblem(USER_ID, 'puzzle', PROBLEM_ID, {
      ...write,
      themeIds: [DEAD_THEME, LIVE_THEME],
    });

    const { data } = mocks.update.mock.calls[0][0];
    expect(data.themeIds).toEqual([LIVE_THEME]);
    expect(data.chunkIds).toBeUndefined();
  });

  it('sends an emptied tag list on as empty, not as left out', async () => {
    await updateMobileProblem(USER_ID, 'puzzle', PROBLEM_ID, { ...write, chunkIds: [] });

    const { data } = mocks.update.mock.calls[0][0];
    expect(data.chunkIds).toEqual([]);
    expect(data.themeIds).toBeUndefined();
  });

  it("writes a puzzle's solution through replacePuzzleSolution, in the core's transaction", async () => {
    const change = { solutionMoves: { from: [], to: [] } };
    mocks.replaceSolution.mockResolvedValue(change);
    await updateMobileProblem(USER_ID, 'puzzle', PROBLEM_ID, write);

    const tx = {};
    const { applyExtraWrites } = mocks.update.mock.calls[0][0];
    expect(await applyExtraWrites(tx, PROBLEM_ID)).toBe(change);
    expect(mocks.replaceSolution).toHaveBeenCalledExactlyOnceWith(tx, PROBLEM_ID, write.solution);
  });

  it('writes no solution for a position-memory problem', async () => {
    await updateMobileProblem(USER_ID, 'memory', PROBLEM_ID, { ...write, solution: [] });

    const { kind, applyExtraWrites, validate } = mocks.update.mock.calls[0][0];
    expect(kind).toBe('memory');
    expect(applyExtraWrites).toBeUndefined();
    expect(validate(USER_ID)).toBeNull();
  });

  it("validates with the web's own rules", async () => {
    await updateMobileProblem(USER_ID, 'puzzle', PROBLEM_ID, { ...write, solution: [] });

    expect(mocks.update.mock.calls[0][0].validate(USER_ID)).toBe('Solution is required');
  });

  it("passes the core's refusal on as the app's error", async () => {
    mocks.update.mockResolvedValue({ error: 'unauthorized' });
    expect(await updateMobileProblem(USER_ID, 'puzzle', PROBLEM_ID, write)).toEqual({
      error: 'notFound',
      status: 404,
    });
  });

  it('answers notFound for an id that is not a UUID without calling the core', async () => {
    expect(await updateMobileProblem(USER_ID, 'puzzle', 'mine', write)).toEqual({
      error: 'notFound',
      status: 404,
    });
    expect(mocks.update).not.toHaveBeenCalled();
  });
});

describe('deleteMobileProblem', () => {
  it("deletes the member's problem", async () => {
    expect(await deleteMobileProblem(USER_ID, 'memory', PROBLEM_ID)).toEqual({ success: true });
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith({
      userId: USER_ID,
      positionId: PROBLEM_ID,
      kind: 'memory',
    });
  });

  it('answers notFound for one already deleted, and for an id that is not a UUID', async () => {
    mocks.remove.mockResolvedValue({ error: 'alreadyDeleted' });
    const notFound = { error: 'notFound', status: 404 };
    expect(await deleteMobileProblem(USER_ID, 'puzzle', PROBLEM_ID)).toEqual(notFound);

    mocks.remove.mockClear();
    expect(await deleteMobileProblem(USER_ID, 'puzzle', 'mine')).toEqual(notFound);
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});

describe('toProblemRefusal', () => {
  it.each(['notFound', 'unauthorized', 'alreadyDeleted'])(
    'answers %s with the one 404, so a hidden or deleted problem is not revealed',
    (code) => {
      expect(toProblemRefusal(code)).toEqual({ error: 'notFound', status: 404 });
    }
  );

  it('sends the terms refusal under the very string the app recognises', () => {
    expect(toProblemRefusal(TERMS_ACCEPTANCE_REQUIRED_ERROR)).toEqual({
      error: 'moderation.termsAcceptanceRequired',
      status: 403,
    });
  });

  it("answers the core's English validation messages as invalid input", () => {
    expect(toProblemRefusal('Title is required')).toEqual({ error: 'invalidInput', status: 422 });
  });
});
