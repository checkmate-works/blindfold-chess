import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

import {
  type ProblemRevisionRow,
  loadMobileProblemHistory,
  toMobileProblemRevision,
} from './problem-history';

const mocks = vi.hoisted(() => ({
  problems: [] as unknown[],
  offered: vi.fn(),
  memberRules: vi.fn(),
  listRevisions: vi.fn(),
}));
vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => mocks.problems }) }),
    }),
  },
}));
vi.mock('./offered-problem', () => ({
  offeredProblemSql: mocks.offered,
  memberProblemSql: mocks.memberRules,
}));
vi.mock('@/lib/positions/content-revision-queries', () => ({
  listContentRevisionsForPosition: mocks.listRevisions,
}));

const PROBLEM = '33333333-3333-4333-8333-333333333333';
const AUTHOR = '22222222-2222-4222-8222-222222222222';
const VIEWER = '11111111-1111-4111-8111-111111111111';

const row = (changes: unknown): ProblemRevisionRow => ({
  id: 'r1',
  createdAt: new Date('2026-12-01T10:00:00Z'),
  changes: changes as ProblemRevisionRow['changes'],
});

const changesOf = (changes: unknown, mayReadText: boolean) =>
  toMobileProblemRevision(row(changes), mayReadText).changes;

const NOTED = [
  [
    { san: 'Qh7+', note: 'The only check' },
    { san: 'Kf8', note: null },
  ],
];
const NOTELESS = [
  [
    { san: 'Qh7+', note: null },
    { san: 'Kf8', note: null },
  ],
];
const OTHER_LINE = [[{ san: 'Qg7#', note: null }]];

describe('toMobileProblemRevision', () => {
  const all = {
    solutionMoves: { from: NOTED, to: OTHER_LINE },
    description: { from: null, to: 'White to move' },
    fen: { from: 'fen before', to: 'fen after' },
    title: { from: 'Old title', to: 'New title' },
  };

  it('sends every field with its values, in a fixed order, to a viewer who may read the text', () => {
    expect(toMobileProblemRevision(row(all), true)).toEqual({
      id: 'r1',
      createdAt: '2026-12-01T10:00:00.000Z',
      changes: [
        { field: 'title', from: 'Old title', to: 'New title' },
        { field: 'fen', from: 'fen before', to: 'fen after' },
        { field: 'description', from: null, to: 'White to move' },
        { field: 'solution', from: NOTED, to: OTHER_LINE, notesWithheld: false },
      ],
    });
  });

  it('sends the position and the moves, but of the text only that it changed, to any other viewer', () => {
    expect(toMobileProblemRevision(row(all), false)).toEqual({
      id: 'r1',
      createdAt: '2026-12-01T10:00:00.000Z',
      changes: [
        { field: 'title', withheld: true },
        { field: 'fen', from: 'fen before', to: 'fen after' },
        { field: 'description', withheld: true },
        { field: 'solution', from: NOTELESS, to: OTHER_LINE, notesWithheld: true },
      ],
    });
  });

  it.each([
    ['before the edit', NOTED, OTHER_LINE, true],
    ['after the edit', OTHER_LINE, NOTED, true],
    ['nowhere', NOTELESS, OTHER_LINE, false],
    ['only as an empty string', [[{ san: 'Qh7+', note: '' }]], OTHER_LINE, false],
  ])('says notes are withheld only when there is one: %s', (_label, from, to, notesWithheld) => {
    const [change] = changesOf({ solutionMoves: { from, to } }, false);

    expect(change).toMatchObject({ field: 'solution', notesWithheld });
    expect(JSON.stringify(change)).not.toContain('The only check');
  });

  it('drops a field it does not know and keeps the rest of the edit', () => {
    const changes = { difficulty: { from: 1, to: 2 }, title: { from: 'a', to: 'b' } };

    expect(changesOf(changes, true)).toEqual([{ field: 'title', from: 'a', to: 'b' }]);
  });

  it.each([
    ['only an unknown field', { difficulty: { from: 1, to: 2 } }],
    ['no field', {}],
    ['no object at all', null],
  ])('keeps the edit, with no changes, when it holds %s', (_label, changes) => {
    expect(toMobileProblemRevision(row(changes), true)).toEqual({
      id: 'r1',
      createdAt: '2026-12-01T10:00:00.000Z',
      changes: [],
    });
  });

  it('sends a title or description value that is not a string as null', () => {
    const changes = { title: { from: 3, to: 'b' }, description: 'broken' };

    expect(changesOf(changes, true)).toEqual([
      { field: 'title', from: null, to: 'b' },
      { field: 'description', from: null, to: null },
    ]);
  });

  it.each([
    ['a side is not a string', { from: null, to: 'fen after' }],
    ['a side is missing', { from: 'fen before' }],
    ['the change is not an object', null],
  ])('drops a position change when %s', (_label, fen) => {
    expect(changesOf({ fen }, true)).toEqual([]);
  });

  it('drops the lines and moves of a solution that are not of the expected shape', () => {
    const from = [
      'not a line',
      [{ san: 'Qh7+', note: 5, extra: 'x' }, { note: 'no move' }, null, 'Kf8'],
    ];

    expect(changesOf({ solutionMoves: { from, to: 'not lines' } }, true)).toEqual([
      { field: 'solution', from: [[{ san: 'Qh7+', note: null }]], to: [], notesWithheld: false },
    ]);
  });
});

describe('loadMobileProblemHistory', () => {
  const revision = (id: string, contentCheckVerdict: string | null) => ({
    revision: {
      ...row({ title: { from: `${id} before`, to: `${id} after` } }),
      id,
      editorId: AUTHOR,
      contentCheckVerdict,
    },
    profile: { id: AUTHOR, username: 'author' },
  });
  const shown = (id: string) => ({ field: 'title', from: `${id} before`, to: `${id} after` });
  const WITHHELD = { field: 'title', withheld: true };

  const titlesFor = async (viewerId?: string) => {
    const history = await loadMobileProblemHistory('puzzle', PROBLEM, viewerId);
    return history?.revisions.map(({ changes }) => changes[0]);
  };

  beforeEach(() => {
    mocks.problems = [{ userId: AUTHOR, meetsMemberRules: true }];
    mocks.offered.mockReset();
    mocks.memberRules.mockReset();
    mocks.listRevisions
      .mockReset()
      .mockResolvedValue([
        revision('unjudged', null),
        revision('flagged', 'flagged'),
        revision('passed', 'passed'),
      ]);
  });

  it('answers null, reading no edits, for a problem the app does not offer the viewer', async () => {
    mocks.problems = [];

    expect(await loadMobileProblemHistory('memory', PROBLEM, VIEWER)).toBeNull();
    expect(mocks.offered).toHaveBeenCalledExactlyOnceWith('memory', PROBLEM, VIEWER);
    expect(mocks.listRevisions).not.toHaveBeenCalled();
  });

  it('answers null for an id that is not one, asking the database nothing', async () => {
    expect(await loadMobileProblemHistory('puzzle', 'nope', VIEWER)).toBeNull();
    expect(mocks.offered).not.toHaveBeenCalled();
  });

  it('answers no revisions for an offered problem that was never edited', async () => {
    mocks.listRevisions.mockResolvedValue([]);

    expect(await loadMobileProblemHistory('puzzle', PROBLEM)).toEqual({ revisions: [] });
  });

  it('sends the author every text of theirs, checked or not', async () => {
    mocks.problems = [{ userId: AUTHOR, meetsMemberRules: false }];

    expect(await titlesFor(AUTHOR)).toEqual([shown('unjudged'), shown('flagged'), shown('passed')]);
  });

  it('sends another member the text of an edit only once the check has passed it', async () => {
    expect(await titlesFor(VIEWER)).toEqual([WITHHELD, WITHHELD, shown('passed')]);
    expect(mocks.memberRules).toHaveBeenCalledExactlyOnceWith(VIEWER);
  });

  it.each([false, null])(
    "sends no text, not even a passed one, when the problem does not meet the rules of another member's (%s), as a featured one may not",
    async (meetsMemberRules) => {
      mocks.problems = [{ userId: AUTHOR, meetsMemberRules }];

      expect(await titlesFor(VIEWER)).toEqual([WITHHELD, WITHHELD, WITHHELD]);
    }
  );

  it.each([AUTHOR, null])(
    'sends a signed-out viewer no text, whoever wrote the problem (%s)',
    async (userId) => {
      mocks.problems = [{ userId, meetsMemberRules: false }];

      expect(await titlesFor()).toEqual([WITHHELD, WITHHELD, WITHHELD]);
      expect(mocks.offered).toHaveBeenCalledExactlyOnceWith('puzzle', PROBLEM, undefined);
      expect(mocks.memberRules).not.toHaveBeenCalled();
    }
  );

  it('names no editor', async () => {
    const history = await loadMobileProblemHistory('puzzle', PROBLEM, VIEWER);

    expect(JSON.stringify(history)).not.toContain('author');
    expect(JSON.stringify(history)).not.toContain(AUTHOR);
  });
});
