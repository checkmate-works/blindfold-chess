import { emptyPositionDraftPayload } from '@blindfold-chess/features/position-draft';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile as mockUserHasProfile } from '@/lib/__mocks__/auth';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import {
  notifyFollowersOfNewPosition,
  notifyPositionForked,
} from '@/lib/notifications/notification';

import { publishPositionDraftForUser } from './publish';

/**
 * Publishing runs the real creation core with its collaborators mocked, as in
 * `lib/positions/user-position-mutations.test.ts`, so these tests see what the
 * transaction would write and which post-commit effects fire.
 */

const mockGetPositionDraftForUser = vi.fn();
const mockFilterLiveTagIds = vi.fn();
const mockValidateAndDedupeTagIds = vi.fn();
const mockValidateForkSource = vi.fn();
const mockPositionInsert = vi.fn();
const mockSolutionInsert = vi.fn();
const mockFeedInsert = vi.fn();
const mockDraftDelete = vi.fn();
const mockEvaluateRanksAfterCreate = vi.fn();

vi.mock('@/lib/auth');
vi.mock('@/lib/legal/terms-acceptance');

vi.mock('./store', () => ({
  getPositionDraftForUser: (...args: unknown[]) => mockGetPositionDraftForUser(...args),
}));

vi.mock('@/lib/positions/tag-validation', () => ({
  filterLiveTagIds: (...args: unknown[]) => mockFilterLiveTagIds(...args),
  validateAndDedupeTagIds: (...args: unknown[]) => mockValidateAndDedupeTagIds(...args),
}));

vi.mock('@/lib/positions/fork', () => ({
  validateForkSource: (...args: unknown[]) => mockValidateForkSource(...args),
  PUZZLE_FORK_SOURCE_TYPES: ['puzzle', 'memory'],
  POSITION_FORK_SOURCE_TYPES: ['memory'],
}));

vi.mock('@/lib/positions/tag-writes', () => ({
  insertPositionTags: vi.fn(),
  replacePositionTags: vi.fn(),
}));

vi.mock('@/lib/notifications/notification');

vi.mock('@/lib/db/rank-evaluation', () => ({
  evaluateRanksAfterCreate: (...args: unknown[]) => mockEvaluateRanksAfterCreate(...args),
}));

vi.mock('@/lib/users/activity-log');

// The glossary pages a published problem expires are covered with the shared
// creation core; `after()` would need a request scope here.
vi.mock('@/lib/glossary/position-term-slugs', () => ({ listTermSlugsOfPosition: async () => [] }));
vi.mock('next/server', async (importActual) => ({
  ...(await importActual<typeof import('next/server')>()),
  after: vi.fn(),
}));

vi.mock('@/lib/db', async () => {
  const schema = await actualDbSchema();
  return {
    ...schema,
    db: {
      transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          insert: (table: unknown) => ({
            values: (values: unknown) => {
              if (table === schema.positions) {
                mockPositionInsert(values);
                return { returning: async () => [{ id: POSITION_ID }] };
              }
              if (table === schema.puzzleSolutions) return mockSolutionInsert(values);
              if (table === schema.feedItems) return mockFeedInsert(values);
              throw new Error('unexpected insert');
            },
          }),
          delete: () => ({
            where: (where: SQL) => ({ returning: () => mockDraftDelete(where) }),
          }),
        }),
    },
  };
});

const dialect = new PgDialect();

const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DRAFT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const POSITION_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const THEME_ID = '11111111-1111-4111-8111-111111111111';
const FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

const PUZZLE_PAYLOAD = {
  ...emptyPositionDraftPayload(),
  fen: FEN,
  title: 'Reply to e4',
  themeIds: [THEME_ID],
  solution: [{ san: 'e5', note: '  symmetric  ' }],
};

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: DRAFT_ID,
    kind: 'puzzle',
    revision: 4,
    payloadVersion: 1,
    payload: PUZZLE_PAYLOAD,
    updatedAt: new Date('2026-12-13T01:02:03.456Z'),
    ...overrides,
  };
}

const publish = (input: { kind: unknown; baseRevision: unknown }) =>
  publishPositionDraftForUser(USER_ID, DRAFT_ID, input);

describe('publishPositionDraftForUser', () => {
  beforeEach(() => {
    mockGetPositionDraftForUser.mockResolvedValue(row());
    mockFilterLiveTagIds.mockImplementation(async (input) => input);
    mockValidateAndDedupeTagIds.mockImplementation(async (input) => ({ ok: true, deduped: input }));
    mockDraftDelete.mockResolvedValue([{ id: DRAFT_ID }]);
    mockEvaluateRanksAfterCreate.mockResolvedValue([]);
  });

  it('answers notFound for an unknown kind without reading the draft', async () => {
    expect(await publish({ kind: 'sequence', baseRevision: 4 })).toEqual({ error: 'notFound' });
    expect(mockGetPositionDraftForUser).not.toHaveBeenCalled();
  });

  it('rejects a base revision that is not a positive integer as draftInvalid', async () => {
    expect(await publish({ kind: 'puzzle', baseRevision: '4' })).toEqual({
      error: 'draftInvalid',
    });
  });

  it('answers notFound for a missing draft or one of the other kind', async () => {
    mockGetPositionDraftForUser.mockResolvedValueOnce(null);
    expect(await publish({ kind: 'puzzle', baseRevision: 4 })).toEqual({ error: 'notFound' });

    mockGetPositionDraftForUser.mockResolvedValueOnce(row({ kind: 'memory' }));
    expect(await publish({ kind: 'puzzle', baseRevision: 4 })).toEqual({ error: 'notFound' });
    expect(mockPositionInsert).not.toHaveBeenCalled();
  });

  it('answers draftConflict with the current row when the draft was saved since the base revision', async () => {
    expect(await publish({ kind: 'puzzle', baseRevision: 3 })).toEqual({
      error: 'draftConflict',
      current: row(),
    });
    expect(mockPositionInsert).not.toHaveBeenCalled();
  });

  it('refuses a draft this build cannot read', async () => {
    mockGetPositionDraftForUser.mockResolvedValue(row({ payload: { version: 99 } }));
    expect(await publish({ kind: 'puzzle', baseRevision: 4 })).toEqual({
      error: 'draftUnreadable',
    });
  });

  it('refuses with draftTagsChanged instead of publishing without a tag that went away', async () => {
    mockFilterLiveTagIds.mockResolvedValue({ themeIds: [], chunkIds: [] });
    expect(await publish({ kind: 'puzzle', baseRevision: 4 })).toEqual({
      error: 'draftTagsChanged',
    });
    expect(mockPositionInsert).not.toHaveBeenCalled();
  });

  it('refuses an unusable fork source through the creation core', async () => {
    mockGetPositionDraftForUser.mockResolvedValue(
      row({ payload: { ...PUZZLE_PAYLOAD, forkedFromId: POSITION_ID } })
    );
    mockValidateForkSource.mockResolvedValue({ ok: false, reason: 'forks_disabled' });
    expect(await publish({ kind: 'puzzle', baseRevision: 4 })).toEqual({
      error: 'fork_source_forks_disabled',
    });
    expect(mockPositionInsert).not.toHaveBeenCalled();
  });

  it('applies the creation core checks, such as the profile requirement', async () => {
    mockUserHasProfile.mockResolvedValueOnce(false);
    expect(await publish({ kind: 'puzzle', baseRevision: 4 })).toEqual({
      error: 'profileRequired',
    });
  });

  it('validates the stored content as a publish would, such as the title length', async () => {
    mockGetPositionDraftForUser.mockResolvedValue(
      row({ payload: { ...PUZZLE_PAYLOAD, title: '' } })
    );
    expect(await publish({ kind: 'puzzle', baseRevision: 4 })).toEqual({
      error: 'Title is required',
    });
  });

  it('creates the puzzle and deletes the draft at the base revision in one transaction', async () => {
    const result = await publish({ kind: 'puzzle', baseRevision: 4 });

    expect(result).toEqual({ success: true, id: POSITION_ID });
    expect(mockPositionInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        fen: FEN,
        title: 'Reply to e4',
        description: null,
        userId: USER_ID,
        type: 'puzzle',
      })
    );
    expect(mockSolutionInsert).toHaveBeenCalledWith({
      positionId: POSITION_ID,
      solutionMoves: [{ san: 'e5', note: 'symmetric' }],
    });
    const { sql, params } = dialect.sqlToQuery(mockDraftDelete.mock.calls[0][0]);
    expect(sql).toContain('"position_drafts"."revision" = $3');
    expect(params).toEqual([DRAFT_ID, USER_ID, 4]);
    expect(mockFeedInsert).toHaveBeenCalled();
    expect(vi.mocked(notifyFollowersOfNewPosition)).toHaveBeenCalled();
  });

  it('writes no puzzle solution for a position-memory draft', async () => {
    mockGetPositionDraftForUser.mockResolvedValue(
      row({ kind: 'memory', payload: { ...PUZZLE_PAYLOAD, solution: [] } })
    );
    expect(await publish({ kind: 'memory', baseRevision: 4 })).toEqual({
      success: true,
      id: POSITION_ID,
    });
    expect(mockSolutionInsert).not.toHaveBeenCalled();
    expect(mockDraftDelete).toHaveBeenCalled();
  });

  it('rolls the publish back and notifies nobody when the draft changed before it could be deleted', async () => {
    mockDraftDelete.mockResolvedValue([]);
    const current = row({ revision: 5 });
    mockGetPositionDraftForUser.mockResolvedValueOnce(row()).mockResolvedValueOnce(current);

    expect(await publish({ kind: 'puzzle', baseRevision: 4 })).toEqual({
      error: 'draftConflict',
      current,
    });
    expect(mockFeedInsert).not.toHaveBeenCalled();
    expect(vi.mocked(notifyFollowersOfNewPosition)).not.toHaveBeenCalled();
    expect(vi.mocked(notifyPositionForked)).not.toHaveBeenCalled();
    expect(mockEvaluateRanksAfterCreate).not.toHaveBeenCalled();
  });

  it('answers notFound when the draft was published or discarded by another request', async () => {
    mockDraftDelete.mockResolvedValue([]);
    mockGetPositionDraftForUser.mockResolvedValueOnce(row()).mockResolvedValueOnce(null);

    expect(await publish({ kind: 'puzzle', baseRevision: 4 })).toEqual({ error: 'notFound' });
    expect(vi.mocked(notifyFollowersOfNewPosition)).not.toHaveBeenCalled();
  });
});
