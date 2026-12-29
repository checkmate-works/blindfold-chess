import { revalidatePath as mockRevalidatePath, revalidateTag } from 'next/cache';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  authenticateAndGuard as mockAuthenticateAndGuard,
  userHasProfile as mockUserHasProfile,
} from '@/lib/__mocks__/auth';
import { DAILY_PUZZLE_CACHE_TAG, glossaryPositionsTag } from '@/lib/cache-tags';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { feedItems, positionContentRevisions } from '@/lib/db/schema';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import {
  notifyFollowersOfNewPosition,
  notifyPositionForked,
} from '@/lib/notifications/notification';
import { logActivityEvent } from '@/lib/users/activity-log';

/**
 * Unit tests for the shared position CRUD cores. Mirrors the mock harness of
 * `lib/chunks/user-chunk-mutations.test.ts` — the deliberately parallel
 * chunk module — with the positions-specific concerns added on top: the
 * `positions.type` kind discriminator, fork-source resolution, tag
 * validation / writes, follower notifications and post-commit rank
 * evaluation.
 */

const mockSelectLimit = vi.fn();
const mockInsertReturning = vi.fn();
const mockInsertValues = vi.fn();
const mockTxUpdateWhere = vi.fn();
const mockTxFeedInsertValues = vi.fn();
const mockTxRevisionInsertValues = vi.fn();
const mockValidateForkSource = vi.fn();
const mockValidateAndDedupeTagIds = vi.fn();
const mockInsertPositionTags = vi.fn();
const mockReplacePositionTags = vi.fn();
const mockEvaluateRanksAfterCreate = vi.fn();

vi.mock('@/lib/auth');

vi.mock('@/lib/legal/terms-acceptance');

vi.mock('@/lib/db/rank-evaluation', () => ({
  evaluateRanksAfterCreate: (...args: unknown[]) => mockEvaluateRanksAfterCreate(...args),
}));

vi.mock('@/lib/notifications/notification');

vi.mock('@/lib/positions/fork', () => ({
  validateForkSource: (...args: unknown[]) => mockValidateForkSource(...args),
  PUZZLE_FORK_SOURCE_TYPES: ['puzzle', 'memory'],
  POSITION_FORK_SOURCE_TYPES: ['memory'],
}));

vi.mock('@/lib/positions/tag-validation', () => ({
  validateAndDedupeTagIds: (...args: unknown[]) => mockValidateAndDedupeTagIds(...args),
}));

vi.mock('@/lib/positions/tag-writes', () => ({
  insertPositionTags: (...args: unknown[]) => mockInsertPositionTags(...args),
  replacePositionTags: (...args: unknown[]) => mockReplacePositionTags(...args),
}));

const mockListTermSlugs = vi.fn();
vi.mock('@/lib/glossary/position-term-slugs', () => ({
  listTermSlugsOfPosition: (...args: unknown[]) => mockListTermSlugs(...args),
}));

// `after()` needs a request scope that a unit test does not have; collect the
// callbacks and run them by hand, as the framework does once the response is sent.
const afterCallbacks: (() => unknown)[] = [];
vi.mock('next/server', async (importActual) => ({
  ...(await importActual<typeof import('next/server')>()),
  after: (callback: () => unknown) => {
    afterCallbacks.push(callback);
  },
}));

async function runAfterResponseWork(): Promise<void> {
  for (const callback of afterCallbacks.splice(0)) await callback();
}

vi.mock('@/lib/users/activity-log');

const mockCheckProblemTextNow = vi.fn();
vi.mock('@/lib/content/check-unchecked-problem-texts', () => ({
  checkProblemTextNow: (...args: unknown[]) => mockCheckProblemTextNow(...args),
}));
const mockCheckProblemRevisionTextsNow = vi.fn();
vi.mock('@/lib/content/check-unchecked-problem-revision-texts', () => ({
  checkProblemRevisionTextsNow: (...args: unknown[]) => mockCheckProblemRevisionTextsNow(...args),
}));

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => mockSelectLimit(),
        }),
      }),
    }),
    // The delete path is a single statement, so it writes on `db` directly;
    // it shares the update spy with the transactional paths.
    update: () => ({
      set: (values: unknown) => ({
        where: (...args: unknown[]) => mockTxUpdateWhere({ values, where: args }),
      }),
    }),
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        insert: (table: unknown) => ({
          values: (values: unknown) => {
            // Discriminate by table identity so the positions insert (which the
            // create path `returning()`s) can be asserted independently of
            // the feed_items insert.
            if (table === feedItems) {
              mockTxFeedInsertValues(values);
              return Promise.resolve();
            }
            if (table === positionContentRevisions) {
              mockTxRevisionInsertValues(values);
              return Promise.resolve();
            }
            mockInsertValues(values);
            return { returning: () => mockInsertReturning() };
          },
        }),
        update: () => ({
          set: (values: unknown) => ({
            where: (...args: unknown[]) => mockTxUpdateWhere({ values, where: args }),
          }),
        }),
      };
      return fn(tx);
    },
  },
}));

const VALID_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const TEST_USER_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const OTHER_USER_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const TEST_POSITION_ID = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const FORK_SOURCE_ID = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

const RATE_LIMIT = { action: 'test_positions', maxAttempts: 10, windowMs: 3_600_000 };

const baseCreateParams = {
  kind: 'memory' as const,
  rateLimit: RATE_LIMIT,
  data: {
    fen: VALID_FEN,
    title: 'Greek Gift setup',
  },
  validate: () => null,
};

beforeEach(() => {
  afterCallbacks.length = 0;
  mockCheckProblemTextNow.mockReset();
  mockCheckProblemRevisionTextsNow.mockReset();
  mockListTermSlugs.mockResolvedValue([]);
});

describe('createPositionEntry', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: TEST_USER_ID } });
    mockValidateAndDedupeTagIds.mockResolvedValue({
      ok: true,
      deduped: { themeIds: undefined, chunkIds: undefined },
    });
    mockInsertReturning.mockResolvedValue([{ id: TEST_POSITION_ID }]);
    mockEvaluateRanksAfterCreate.mockResolvedValue([]);
  });

  it('propagates signInRequired from the guard', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });

    const { createPositionEntry } = await import('./user-position-mutations');
    const result = await createPositionEntry(baseCreateParams);

    expect(result).toEqual({ error: 'signInRequired' });
    expect(mockInsertReturning).not.toHaveBeenCalled();
  });

  it('rejects a provisional author with profileRequired before the position lands', async () => {
    mockUserHasProfile.mockResolvedValueOnce(false);

    const { createPositionEntry } = await import('./user-position-mutations');
    const result = await createPositionEntry(baseCreateParams);

    expect(result).toEqual({ error: 'profileRequired' });
    expect(mockInsertReturning).not.toHaveBeenCalled();
  });

  it('returns the error from the caller-supplied validate callback', async () => {
    const { createPositionEntry } = await import('./user-position-mutations');
    const result = await createPositionEntry({
      ...baseCreateParams,
      validate: () => 'fenInvalid',
    });

    expect(result).toEqual({ error: 'fenInvalid' });
    expect(mockInsertReturning).not.toHaveBeenCalled();
  });

  it('maps a failed fork-source validation to a fork_source_* error', async () => {
    mockValidateForkSource.mockResolvedValue({ ok: false, reason: 'forks_disabled' });

    const { createPositionEntry } = await import('./user-position-mutations');
    const result = await createPositionEntry({
      ...baseCreateParams,
      data: { ...baseCreateParams.data, forkedFromId: FORK_SOURCE_ID },
    });

    expect(result).toEqual({ error: 'fork_source_forks_disabled' });
    expect(mockInsertReturning).not.toHaveBeenCalled();
  });

  it('persists the resolved fork source id when fork validation succeeds', async () => {
    mockValidateForkSource.mockResolvedValue({
      ok: true,
      source: { id: FORK_SOURCE_ID, userId: OTHER_USER_ID, title: 'Original' },
    });

    const { createPositionEntry } = await import('./user-position-mutations');
    const result = await createPositionEntry({
      ...baseCreateParams,
      data: { ...baseCreateParams.data, forkedFromId: FORK_SOURCE_ID },
    });

    expect(result).toMatchObject({ success: true, id: TEST_POSITION_ID });
    expect(mockValidateForkSource).toHaveBeenCalledWith({
      forkedFromId: FORK_SOURCE_ID,
      currentUserId: TEST_USER_ID,
      sourceTypes: ['memory'],
    });
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({ forkedFromId: FORK_SOURCE_ID })
    );
  });

  it('allows a puzzle to be created from a memory-type fork source', async () => {
    mockValidateForkSource.mockResolvedValue({
      ok: true,
      source: {
        id: FORK_SOURCE_ID,
        userId: OTHER_USER_ID,
        title: 'Original memory position',
        type: 'memory',
      },
    });

    const { createPositionEntry } = await import('./user-position-mutations');
    await createPositionEntry({
      ...baseCreateParams,
      kind: 'puzzle',
      data: { ...baseCreateParams.data, forkedFromId: FORK_SOURCE_ID },
    });

    expect(mockValidateForkSource).toHaveBeenCalledWith({
      forkedFromId: FORK_SOURCE_ID,
      currentUserId: TEST_USER_ID,
      sourceTypes: ['puzzle', 'memory'],
    });
  });

  describe('notifyPositionForked', () => {
    it('notifies the fork source owner with sourceType "memory" when a puzzle is created from a position-memory entry', async () => {
      mockValidateForkSource.mockResolvedValue({
        ok: true,
        source: { id: FORK_SOURCE_ID, userId: OTHER_USER_ID, title: 'Original', type: 'memory' },
      });

      const { createPositionEntry } = await import('./user-position-mutations');
      await createPositionEntry({
        ...baseCreateParams,
        kind: 'puzzle',
        data: { ...baseCreateParams.data, forkedFromId: FORK_SOURCE_ID },
      });

      expect(vi.mocked(notifyPositionForked)).toHaveBeenCalledWith({
        actorId: TEST_USER_ID,
        ownerId: OTHER_USER_ID,
        newPositionId: TEST_POSITION_ID,
        outputType: 'puzzle',
        sourceType: 'memory',
      });
    });

    it('notifies with sourceType "puzzle" for a same-type puzzle fork', async () => {
      mockValidateForkSource.mockResolvedValue({
        ok: true,
        source: { id: FORK_SOURCE_ID, userId: OTHER_USER_ID, title: 'Original', type: 'puzzle' },
      });

      const { createPositionEntry } = await import('./user-position-mutations');
      await createPositionEntry({
        ...baseCreateParams,
        kind: 'puzzle',
        data: { ...baseCreateParams.data, forkedFromId: FORK_SOURCE_ID },
      });

      expect(vi.mocked(notifyPositionForked)).toHaveBeenCalledWith(
        expect.objectContaining({ outputType: 'puzzle', sourceType: 'puzzle' })
      );
    });

    it('notifies with outputType "memory" for a same-type position-memory fork', async () => {
      mockValidateForkSource.mockResolvedValue({
        ok: true,
        source: { id: FORK_SOURCE_ID, userId: OTHER_USER_ID, title: 'Original', type: 'memory' },
      });

      const { createPositionEntry } = await import('./user-position-mutations');
      await createPositionEntry({
        ...baseCreateParams,
        kind: 'memory',
        data: { ...baseCreateParams.data, forkedFromId: FORK_SOURCE_ID },
      });

      expect(vi.mocked(notifyPositionForked)).toHaveBeenCalledWith({
        actorId: TEST_USER_ID,
        ownerId: OTHER_USER_ID,
        newPositionId: TEST_POSITION_ID,
        outputType: 'memory',
        sourceType: 'memory',
      });
    });

    it('does not notify on a self-fork (source owner is the creator)', async () => {
      mockValidateForkSource.mockResolvedValue({
        ok: true,
        source: {
          id: FORK_SOURCE_ID,
          userId: TEST_USER_ID,
          title: 'My own puzzle',
          type: 'puzzle',
        },
      });

      const { createPositionEntry } = await import('./user-position-mutations');
      await createPositionEntry({
        ...baseCreateParams,
        kind: 'puzzle',
        data: { ...baseCreateParams.data, forkedFromId: FORK_SOURCE_ID },
      });

      expect(vi.mocked(notifyPositionForked)).not.toHaveBeenCalled();
    });

    it('does not notify when the fork source owner was anonymised (userId null)', async () => {
      mockValidateForkSource.mockResolvedValue({
        ok: true,
        source: { id: FORK_SOURCE_ID, userId: null, title: 'Orphaned source', type: 'puzzle' },
      });

      const { createPositionEntry } = await import('./user-position-mutations');
      await createPositionEntry({
        ...baseCreateParams,
        kind: 'puzzle',
        data: { ...baseCreateParams.data, forkedFromId: FORK_SOURCE_ID },
      });

      expect(vi.mocked(notifyPositionForked)).not.toHaveBeenCalled();
    });

    it('does not notify when the create has no fork source at all', async () => {
      const { createPositionEntry } = await import('./user-position-mutations');
      await createPositionEntry({ ...baseCreateParams, kind: 'puzzle' });

      expect(vi.mocked(notifyPositionForked)).not.toHaveBeenCalled();
    });
  });

  it('propagates tag validation errors', async () => {
    mockValidateAndDedupeTagIds.mockResolvedValue({ ok: false, error: 'invalidTheme' });

    const { createPositionEntry } = await import('./user-position-mutations');
    const result = await createPositionEntry(baseCreateParams);

    expect(result).toEqual({ error: 'invalidTheme' });
    expect(mockInsertReturning).not.toHaveBeenCalled();
  });

  it('inserts trimmed fields with the authenticated user and the kind discriminator', async () => {
    const { createPositionEntry } = await import('./user-position-mutations');
    const result = await createPositionEntry({
      ...baseCreateParams,
      data: {
        fen: `  ${VALID_FEN}  `,
        title: '  Greek Gift setup  ',
        description: '   ',
      },
    });

    expect(result).toMatchObject({ success: true, id: TEST_POSITION_ID });
    expect(mockInsertValues).toHaveBeenCalledWith({
      fen: VALID_FEN,
      title: 'Greek Gift setup',
      // Whitespace-only description normalizes to null.
      description: null,
      userId: TEST_USER_ID,
      type: 'memory',
      forkedFromId: null,
    });
  });

  it('runs extra writes and tag inserts inside the transaction, keyed by the new id', async () => {
    const applyExtraWrites = vi.fn();
    mockValidateAndDedupeTagIds.mockResolvedValue({
      ok: true,
      deduped: { themeIds: ['theme-1'], chunkIds: ['chunk-1'] },
    });

    const { createPositionEntry } = await import('./user-position-mutations');
    await createPositionEntry({ ...baseCreateParams, applyExtraWrites });

    expect(applyExtraWrites).toHaveBeenCalledWith(expect.anything(), TEST_POSITION_ID);
    expect(mockInsertPositionTags).toHaveBeenCalledWith(
      expect.anything(),
      TEST_POSITION_ID,
      TEST_USER_ID,
      ['theme-1'],
      ['chunk-1']
    );
  });

  it('emits a feed_items row and notifies followers with the position type', async () => {
    const { createPositionEntry } = await import('./user-position-mutations');
    await createPositionEntry(baseCreateParams);

    expect(mockTxFeedInsertValues).toHaveBeenCalledWith({
      entityType: 'position',
      entityId: TEST_POSITION_ID,
      actorId: TEST_USER_ID,
      metadata: { type: 'memory' },
    });
    expect(vi.mocked(notifyFollowersOfNewPosition)).toHaveBeenCalledWith({
      actorId: TEST_USER_ID,
      positionId: TEST_POSITION_ID,
      positionType: 'memory',
    });
  });

  it('surfaces granted belt ranks from the post-commit evaluation', async () => {
    const grantedRank = { slug: '2kyu', name: '2kyu' };
    mockEvaluateRanksAfterCreate.mockResolvedValue([grantedRank]);

    const { createPositionEntry } = await import('./user-position-mutations');
    const result = await createPositionEntry(baseCreateParams);

    expect(mockEvaluateRanksAfterCreate).toHaveBeenCalledWith(TEST_USER_ID, 'position create');
    expect(result).toMatchObject({ success: true, grantedRanks: [grantedRank] });
  });

  // Revalidation is deliberately absent — every practice route is dynamic and
  // the preview clients `router.push` to the new detail page on success.
  it("uses the kind's own segment, revalidating nothing", async () => {
    const { createPositionEntry } = await import('./user-position-mutations');
    await createPositionEntry({ ...baseCreateParams, kind: 'puzzle' });

    expect(mockRevalidatePath).not.toHaveBeenCalled();
    expect(mockInsertValues).toHaveBeenCalledWith(expect.objectContaining({ type: 'puzzle' }));
  });
});

const baseUpdateParams = {
  kind: 'memory' as const,
  rateLimit: RATE_LIMIT,
  data: {
    id: TEST_POSITION_ID,
    fen: VALID_FEN,
    title: 'Updated title',
  },
  validate: () => null,
};

const ownedRow = {
  id: TEST_POSITION_ID,
  userId: TEST_USER_ID,
  type: 'memory',
  deletedAt: null,
  fen: 'old-fen',
  title: 'Old title',
  description: 'Old description',
};

describe('updatePositionEntry', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: TEST_USER_ID } });
    mockValidateAndDedupeTagIds.mockResolvedValue({
      ok: true,
      deduped: { themeIds: undefined, chunkIds: undefined },
    });
    mockSelectLimit.mockResolvedValue([ownedRow]);
  });

  it('propagates signInRequired from the guard', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });

    const { updatePositionEntry } = await import('./user-position-mutations');
    const result = await updatePositionEntry(baseUpdateParams);

    expect(result).toEqual({ error: 'signInRequired' });
    expect(mockSelectLimit).not.toHaveBeenCalled();
  });

  it('returns the error from the caller-supplied validate callback', async () => {
    const { updatePositionEntry } = await import('./user-position-mutations');
    const result = await updatePositionEntry({
      ...baseUpdateParams,
      validate: () => 'titleRequired',
    });

    expect(result).toEqual({ error: 'titleRequired' });
    expect(mockTxUpdateWhere).not.toHaveBeenCalled();
  });

  it('returns notFound when the position does not exist', async () => {
    mockSelectLimit.mockResolvedValue([]);

    const { updatePositionEntry } = await import('./user-position-mutations');
    const result = await updatePositionEntry(baseUpdateParams);

    expect(result).toEqual({ error: 'notFound' });
    expect(mockTxUpdateWhere).not.toHaveBeenCalled();
  });

  it('returns notFound when the row is of a different kind (id of the wrong type must look nonexistent)', async () => {
    mockSelectLimit.mockResolvedValue([{ ...ownedRow, type: 'puzzle' }]);

    const { updatePositionEntry } = await import('./user-position-mutations');
    const result = await updatePositionEntry(baseUpdateParams);

    expect(result).toEqual({ error: 'notFound' });
    expect(mockTxUpdateWhere).not.toHaveBeenCalled();
  });

  it('returns unauthorized when the caller is not the owner', async () => {
    mockSelectLimit.mockResolvedValue([{ ...ownedRow, userId: OTHER_USER_ID }]);

    const { updatePositionEntry } = await import('./user-position-mutations');
    const result = await updatePositionEntry(baseUpdateParams);

    expect(result).toEqual({ error: 'unauthorized' });
    expect(mockTxUpdateWhere).not.toHaveBeenCalled();
  });

  it('returns alreadyDeleted when the position is soft-deleted', async () => {
    mockSelectLimit.mockResolvedValue([{ ...ownedRow, deletedAt: new Date('2025-01-01') }]);

    const { updatePositionEntry } = await import('./user-position-mutations');
    const result = await updatePositionEntry(baseUpdateParams);

    expect(result).toEqual({ error: 'alreadyDeleted' });
    expect(mockTxUpdateWhere).not.toHaveBeenCalled();
  });

  it('propagates tag validation errors', async () => {
    mockValidateAndDedupeTagIds.mockResolvedValue({ ok: false, error: 'invalidChunk' });

    const { updatePositionEntry } = await import('./user-position-mutations');
    const result = await updatePositionEntry(baseUpdateParams);

    expect(result).toEqual({ error: 'invalidChunk' });
    expect(mockTxUpdateWhere).not.toHaveBeenCalled();
  });

  it('writes trimmed values, replaces tags and runs extra writes in the transaction', async () => {
    const applyExtraWrites = vi.fn();
    mockValidateAndDedupeTagIds.mockResolvedValue({
      ok: true,
      deduped: { themeIds: ['theme-1'], chunkIds: undefined },
    });

    const { updatePositionEntry } = await import('./user-position-mutations');
    const result = await updatePositionEntry({
      ...baseUpdateParams,
      data: {
        id: TEST_POSITION_ID,
        fen: `  ${VALID_FEN} `,
        title: ' Updated title ',
        description: '',
      },
      applyExtraWrites,
    });

    expect(result).toEqual({ success: true });
    expect(mockTxUpdateWhere).toHaveBeenCalledTimes(1);
    const updateCall = mockTxUpdateWhere.mock.calls[0][0] as { values: Record<string, unknown> };
    expect(updateCall.values).toEqual({
      fen: VALID_FEN,
      title: 'Updated title',
      description: null,
    });
    expect(applyExtraWrites).toHaveBeenCalledWith(expect.anything(), TEST_POSITION_ID);
    expect(mockReplacePositionTags).toHaveBeenCalledWith(
      expect.anything(),
      TEST_POSITION_ID,
      TEST_USER_ID,
      ['theme-1'],
      undefined
    );
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it('logs an update activity event with old → new changes', async () => {
    const { updatePositionEntry } = await import('./user-position-mutations');
    await updatePositionEntry(baseUpdateParams);

    expect(vi.mocked(logActivityEvent)).toHaveBeenCalledWith({
      userId: TEST_USER_ID,
      action: 'update_position',
      targetType: 'position',
      targetId: TEST_POSITION_ID,
      metadata: {
        type: 'memory',
        changes: {
          fen: { from: 'old-fen', to: VALID_FEN },
          title: { from: 'Old title', to: 'Updated title' },
          description: { from: 'Old description', to: null },
        },
      },
    });
  });

  it('inserts a position_content_revisions row (inside the transaction) with the same changes plus any extra diff', async () => {
    const applyExtraWrites = vi.fn().mockResolvedValue({
      solutionMoves: { from: [[{ san: 'Nf3', note: null }]], to: [[{ san: 'Bg5', note: null }]] },
    });

    const { updatePositionEntry } = await import('./user-position-mutations');
    const result = await updatePositionEntry({ ...baseUpdateParams, applyExtraWrites });

    expect(result).toEqual({ success: true });
    expect(mockTxRevisionInsertValues).toHaveBeenCalledWith({
      positionId: TEST_POSITION_ID,
      editorId: TEST_USER_ID,
      changes: {
        fen: { from: 'old-fen', to: VALID_FEN },
        title: { from: 'Old title', to: 'Updated title' },
        description: { from: 'Old description', to: null },
        solutionMoves: {
          from: [[{ san: 'Nf3', note: null }]],
          to: [[{ san: 'Bg5', note: null }]],
        },
      },
    });
  });

  it('skips the activity log and the revision row when nothing changed (no-op edit)', async () => {
    mockSelectLimit.mockResolvedValue([
      { ...ownedRow, fen: VALID_FEN, title: 'Updated title', description: null },
    ]);

    const { updatePositionEntry } = await import('./user-position-mutations');
    const result = await updatePositionEntry(baseUpdateParams);

    expect(result).toEqual({ success: true });
    expect(vi.mocked(logActivityEvent)).not.toHaveBeenCalled();
    expect(mockTxRevisionInsertValues).not.toHaveBeenCalled();
  });

  it('uses the puzzle activity verb for puzzle updates', async () => {
    mockSelectLimit.mockResolvedValue([{ ...ownedRow, type: 'puzzle' }]);

    const { updatePositionEntry } = await import('./user-position-mutations');
    await updatePositionEntry({ ...baseUpdateParams, kind: 'puzzle' });

    expect(vi.mocked(logActivityEvent)).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'update_puzzle' })
    );
  });
});

const baseDeleteParams = {
  positionId: TEST_POSITION_ID,
  locale: 'ja',
  kind: 'memory' as const,
  rateLimit: RATE_LIMIT,
};

describe('deletePositionEntry', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: TEST_USER_ID } });
    mockSelectLimit.mockResolvedValue([ownedRow]);
  });

  it('propagates signInRequired from the guard', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });

    const { deletePositionEntry } = await import('./user-position-mutations');
    const result = await deletePositionEntry(baseDeleteParams);

    expect(result).toEqual({ error: 'signInRequired' });
    expect(mockSelectLimit).not.toHaveBeenCalled();
  });

  it('returns notFound when the position does not exist or is of a different kind', async () => {
    const { deletePositionEntry } = await import('./user-position-mutations');

    mockSelectLimit.mockResolvedValue([]);
    expect(await deletePositionEntry(baseDeleteParams)).toEqual({ error: 'notFound' });

    mockSelectLimit.mockResolvedValue([{ ...ownedRow, type: 'puzzle' }]);
    expect(await deletePositionEntry(baseDeleteParams)).toEqual({ error: 'notFound' });

    expect(mockTxUpdateWhere).not.toHaveBeenCalled();
  });

  it('returns unauthorized when the caller is not the owner', async () => {
    mockSelectLimit.mockResolvedValue([{ ...ownedRow, userId: OTHER_USER_ID }]);

    const { deletePositionEntry } = await import('./user-position-mutations');
    const result = await deletePositionEntry(baseDeleteParams);

    expect(result).toEqual({ error: 'unauthorized' });
    expect(mockTxUpdateWhere).not.toHaveBeenCalled();
  });

  it('returns alreadyDeleted when the position is already soft-deleted', async () => {
    mockSelectLimit.mockResolvedValue([{ ...ownedRow, deletedAt: new Date('2025-01-01') }]);

    const { deletePositionEntry } = await import('./user-position-mutations');
    const result = await deletePositionEntry(baseDeleteParams);

    expect(result).toEqual({ error: 'alreadyDeleted' });
    expect(mockTxUpdateWhere).not.toHaveBeenCalled();
  });

  it('soft-deletes the row, revalidating nothing', async () => {
    const { deletePositionEntry } = await import('./user-position-mutations');
    const result = await deletePositionEntry(baseDeleteParams);

    expect(result).toEqual({ success: true });
    expect(mockTxUpdateWhere).toHaveBeenCalledTimes(1);
    const updateCall = mockTxUpdateWhere.mock.calls[0][0] as { values: Record<string, unknown> };
    expect(updateCall.values.deletedAt).toBeInstanceOf(Date);
    // Soft-delete leaves the row as the durable record — no activity log.
    expect(vi.mocked(logActivityEvent)).not.toHaveBeenCalled();
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });
});

describe('the glossary pages that list the problem', () => {
  const FORK_THEME_ID = 'theme-fork';
  const PIN_THEME_ID = 'theme-pin';

  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: TEST_USER_ID } });
    mockSelectLimit.mockResolvedValue([ownedRow]);
    mockInsertReturning.mockResolvedValue([{ id: TEST_POSITION_ID }]);
    mockEvaluateRanksAfterCreate.mockResolvedValue([]);
    mockValidateAndDedupeTagIds.mockResolvedValue({
      ok: true,
      deduped: { themeIds: [PIN_THEME_ID], chunkIds: undefined },
    });
  });

  /** The tags expired before the response is sent, and those expired after it. */
  async function expiredTags(): Promise<{ before: unknown[]; after: unknown[] }> {
    const before = vi.mocked(revalidateTag).mock.calls.map(([tag]) => tag);
    vi.mocked(revalidateTag).mockClear();
    await runAfterResponseWork();
    return { before, after: vi.mocked(revalidateTag).mock.calls.map(([tag]) => tag) };
  }

  it('are expired for the tags a new problem gets', async () => {
    mockListTermSlugs.mockResolvedValue(['pin']);
    const { createPositionEntry } = await import('./user-position-mutations');
    await createPositionEntry(baseCreateParams);

    expect(mockListTermSlugs).toHaveBeenCalledWith({ themeIds: [PIN_THEME_ID] });
    expect(await expiredTags()).toEqual({ before: [], after: [glossaryPositionsTag('pin')] });
  });

  it('are expired for both the old and the new tags of an edited problem', async () => {
    // Read while the old link still exists: the replacement drops it.
    let linkedThemeIds = [FORK_THEME_ID];
    mockReplacePositionTags.mockImplementation(async () => {
      linkedThemeIds = [PIN_THEME_ID];
    });
    const slugOf: Record<string, string> = { [FORK_THEME_ID]: 'fork', [PIN_THEME_ID]: 'pin' };
    mockListTermSlugs.mockImplementation(async ({ themeIds = [] }: { themeIds?: string[] }) =>
      [...linkedThemeIds, ...themeIds].map((id) => slugOf[id])
    );

    const { updatePositionEntry } = await import('./user-position-mutations');
    await updatePositionEntry(baseUpdateParams);

    expect(await expiredTags()).toEqual({
      before: [],
      after: [glossaryPositionsTag('fork'), glossaryPositionsTag('pin')],
    });
  });

  it('are expired when the problem is deleted, but only after the response', async () => {
    mockListTermSlugs.mockResolvedValue(['fork']);
    const { deletePositionEntry } = await import('./user-position-mutations');
    await deletePositionEntry(baseDeleteParams);

    expect(mockListTermSlugs).toHaveBeenCalledWith({ positionId: TEST_POSITION_ID });
    expect(await expiredTags()).toEqual({ before: [], after: [glossaryPositionsTag('fork')] });
  });
});

describe('the Daily Puzzle', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: TEST_USER_ID } });
    mockInsertReturning.mockResolvedValue([{ id: TEST_POSITION_ID }]);
    mockEvaluateRanksAfterCreate.mockResolvedValue([]);
    mockValidateAndDedupeTagIds.mockResolvedValue({
      ok: true,
      deduped: { themeIds: undefined, chunkIds: undefined },
    });
  });

  it('is picked again after the response when an author edits or deletes a puzzle', async () => {
    mockSelectLimit.mockResolvedValue([{ ...ownedRow, type: 'puzzle' }]);
    const { updatePositionEntry, deletePositionEntry } = await import('./user-position-mutations');

    for (const write of [
      () => updatePositionEntry({ ...baseUpdateParams, kind: 'puzzle' }),
      () => deletePositionEntry({ ...baseDeleteParams, kind: 'puzzle' }),
    ]) {
      vi.mocked(revalidateTag).mockClear();
      expect(await write()).toEqual({ success: true });
      expect(revalidateTag).not.toHaveBeenCalled();
      await runAfterResponseWork();
      expect(vi.mocked(revalidateTag).mock.calls).toEqual([
        [DAILY_PUZZLE_CACHE_TAG, { expire: 0 }],
      ]);
    }
  });

  it('is left alone by a new puzzle and by position-memory problems', async () => {
    mockSelectLimit.mockResolvedValue([ownedRow]);
    const { createPositionEntry, updatePositionEntry, deletePositionEntry } =
      await import('./user-position-mutations');

    await createPositionEntry({ ...baseCreateParams, kind: 'puzzle' });
    await updatePositionEntry(baseUpdateParams);
    await deletePositionEntry(baseDeleteParams);
    await runAfterResponseWork();

    expect(revalidateTag).not.toHaveBeenCalled();
  });
});

describe('the text check', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: TEST_USER_ID } });
    mockInsertReturning.mockResolvedValue([{ id: TEST_POSITION_ID }]);
    mockEvaluateRanksAfterCreate.mockResolvedValue([]);
    mockValidateAndDedupeTagIds.mockResolvedValue({
      ok: true,
      deduped: { themeIds: undefined, chunkIds: undefined },
    });
  });

  it('reads a created or edited puzzle after the response, not before it', async () => {
    mockSelectLimit.mockResolvedValue([{ ...ownedRow, type: 'puzzle' }]);
    const { createPositionEntry, updatePositionEntry } = await import('./user-position-mutations');

    for (const write of [
      () => createPositionEntry({ ...baseCreateParams, kind: 'puzzle' }),
      () => updatePositionEntry({ ...baseUpdateParams, kind: 'puzzle' }),
    ]) {
      mockCheckProblemTextNow.mockClear();
      expect(await write()).toMatchObject({ success: true });
      expect(mockCheckProblemTextNow).not.toHaveBeenCalled();
      await runAfterResponseWork();
      expect(mockCheckProblemTextNow).toHaveBeenCalledExactlyOnceWith(TEST_POSITION_ID);
    }
  });

  it('reads a position-memory problem too, but none that was refused', async () => {
    mockSelectLimit.mockResolvedValue([ownedRow]);
    const { createPositionEntry, updatePositionEntry } = await import('./user-position-mutations');

    await createPositionEntry(baseCreateParams);
    await updatePositionEntry(baseUpdateParams);
    await runAfterResponseWork();
    expect(mockCheckProblemTextNow.mock.calls).toEqual([[TEST_POSITION_ID], [TEST_POSITION_ID]]);

    afterCallbacks.length = 0;
    mockCheckProblemTextNow.mockClear();
    mockCheckProblemRevisionTextsNow.mockClear();
    await createPositionEntry({ ...baseCreateParams, validate: () => 'invalid' });
    await runAfterResponseWork();
    expect(mockCheckProblemTextNow).not.toHaveBeenCalled();
    expect(mockCheckProblemRevisionTextsNow).not.toHaveBeenCalled();
  });

  it("reads the problem's edit history after the response too, once its current text was read", async () => {
    mockSelectLimit.mockResolvedValue([{ ...ownedRow, type: 'puzzle' }]);
    const order: string[] = [];
    mockCheckProblemTextNow.mockImplementation(async () => {
      await Promise.resolve();
      order.push('current text');
    });
    mockCheckProblemRevisionTextsNow.mockImplementation(async () => {
      order.push('edit history');
    });
    const { updatePositionEntry } = await import('./user-position-mutations');

    expect(await updatePositionEntry({ ...baseUpdateParams, kind: 'puzzle' })).toMatchObject({
      success: true,
    });
    expect(mockCheckProblemRevisionTextsNow).not.toHaveBeenCalled();
    await runAfterResponseWork();

    expect(mockCheckProblemRevisionTextsNow).toHaveBeenCalledExactlyOnceWith(TEST_POSITION_ID);
    expect(order).toEqual(['current text', 'edit history']);
  });
});

describe('terms acceptance', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: TEST_USER_ID } });
    mockSelectLimit.mockResolvedValue([ownedRow]);
  });

  it.each([
    [
      'createPositionEntry',
      async () => (await import('./user-position-mutations')).createPositionEntry(baseCreateParams),
    ],
    [
      'updatePositionEntry',
      async () => (await import('./user-position-mutations')).updatePositionEntry(baseUpdateParams),
    ],
  ])(
    '%s refuses a member who has not accepted the current terms and writes nothing',
    async (_name, run) => {
      vi.mocked(requireCurrentTermsAcceptance).mockResolvedValueOnce({
        error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
      });

      const result = await run();

      expect(result).toEqual({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
      expect(requireCurrentTermsAcceptance).toHaveBeenCalledWith(TEST_USER_ID);
      expect(mockSelectLimit).not.toHaveBeenCalled();
      expect(mockInsertReturning).not.toHaveBeenCalled();
      expect(mockTxUpdateWhere).not.toHaveBeenCalled();
    }
  );

  it('deletePositionEntry does not ask for the current terms, since deleting publishes nothing', async () => {
    const { deletePositionEntry } = await import('./user-position-mutations');
    await deletePositionEntry(baseDeleteParams);

    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
  });
});

describe('createPositionEntryForUser', () => {
  beforeEach(() => {
    mockValidateAndDedupeTagIds.mockResolvedValue({
      ok: true,
      deduped: { themeIds: undefined, chunkIds: undefined },
    });
    mockInsertReturning.mockResolvedValue([{ id: TEST_POSITION_ID }]);
    mockEvaluateRanksAfterCreate.mockResolvedValue([]);
  });

  const baseCoreParams = {
    userId: TEST_USER_ID,
    kind: 'memory' as const,
    data: baseCreateParams.data,
    validate: () => null,
  };

  it('creates the position for the given user without reading the cookie session', async () => {
    const { createPositionEntryForUser } = await import('./user-position-mutations');
    const result = await createPositionEntryForUser(baseCoreParams);

    expect(result).toEqual({ success: true, id: TEST_POSITION_ID });
    expect(mockAuthenticateAndGuard).not.toHaveBeenCalled();
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({ userId: TEST_USER_ID })
    );
  });

  it('requires a profile itself, so every entry point that calls it inherits the check', async () => {
    mockUserHasProfile.mockResolvedValueOnce(false);

    const { createPositionEntryForUser } = await import('./user-position-mutations');
    const result = await createPositionEntryForUser(baseCoreParams);

    expect(result).toEqual({ error: 'profileRequired' });
    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
    expect(mockInsertReturning).not.toHaveBeenCalled();
  });

  it('requires the current terms itself', async () => {
    vi.mocked(requireCurrentTermsAcceptance).mockResolvedValueOnce({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });

    const { createPositionEntryForUser } = await import('./user-position-mutations');
    const result = await createPositionEntryForUser(baseCoreParams);

    expect(result).toEqual({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
    expect(mockInsertReturning).not.toHaveBeenCalled();
  });

  it('runs no notification or rank evaluation when applyExtraWrites throws and the creation rolls back', async () => {
    const { createPositionEntryForUser } = await import('./user-position-mutations');
    await expect(
      createPositionEntryForUser({
        ...baseCoreParams,
        applyExtraWrites: async () => {
          throw new Error('rolled back');
        },
      })
    ).rejects.toThrow('rolled back');

    expect(mockTxFeedInsertValues).not.toHaveBeenCalled();
    expect(vi.mocked(notifyFollowersOfNewPosition)).not.toHaveBeenCalled();
    expect(vi.mocked(notifyPositionForked)).not.toHaveBeenCalled();
    expect(mockEvaluateRanksAfterCreate).not.toHaveBeenCalled();
  });
});

describe('updatePositionEntryForUser', () => {
  beforeEach(() => {
    mockValidateAndDedupeTagIds.mockResolvedValue({
      ok: true,
      deduped: { themeIds: undefined, chunkIds: undefined },
    });
    mockSelectLimit.mockResolvedValue([ownedRow]);
  });

  const baseCoreParams = {
    userId: TEST_USER_ID,
    kind: 'memory' as const,
    data: baseUpdateParams.data,
    validate: () => null,
  };

  it('updates the row for the given user without reading the cookie session', async () => {
    const { updatePositionEntryForUser } = await import('./user-position-mutations');
    const result = await updatePositionEntryForUser(baseCoreParams);

    expect(result).toEqual({ success: true });
    expect(mockAuthenticateAndGuard).not.toHaveBeenCalled();
    expect(mockTxUpdateWhere).toHaveBeenCalledTimes(1);
    expect(mockTxRevisionInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({ positionId: TEST_POSITION_ID, editorId: TEST_USER_ID })
    );
  });

  it("refuses another member's row as unauthorized", async () => {
    mockSelectLimit.mockResolvedValue([{ ...ownedRow, userId: OTHER_USER_ID }]);

    const { updatePositionEntryForUser } = await import('./user-position-mutations');
    const result = await updatePositionEntryForUser(baseCoreParams);

    expect(result).toEqual({ error: 'unauthorized' });
    expect(mockTxUpdateWhere).not.toHaveBeenCalled();
  });

  it('requires the current terms itself, so every entry point that calls it inherits the check', async () => {
    vi.mocked(requireCurrentTermsAcceptance).mockResolvedValueOnce({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });

    const { updatePositionEntryForUser } = await import('./user-position-mutations');
    const result = await updatePositionEntryForUser(baseCoreParams);

    expect(result).toEqual({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
    expect(mockTxUpdateWhere).not.toHaveBeenCalled();
  });

  it('asks for no profile, so an author without one can still correct their problem', async () => {
    const { updatePositionEntryForUser } = await import('./user-position-mutations');
    await updatePositionEntryForUser(baseCoreParams);

    expect(mockUserHasProfile).not.toHaveBeenCalled();
  });
});

describe('deletePositionEntryForUser', () => {
  const baseCoreParams = {
    userId: TEST_USER_ID,
    positionId: TEST_POSITION_ID,
    kind: 'memory' as const,
  };

  it('soft-deletes the row for the given user, asking for no session, profile or terms', async () => {
    mockSelectLimit.mockResolvedValue([ownedRow]);

    const { deletePositionEntryForUser } = await import('./user-position-mutations');
    const result = await deletePositionEntryForUser(baseCoreParams);

    expect(result).toEqual({ success: true });
    expect(mockTxUpdateWhere).toHaveBeenCalledWith(
      expect.objectContaining({ values: { deletedAt: expect.any(Date) } })
    );
    expect(mockAuthenticateAndGuard).not.toHaveBeenCalled();
    expect(mockUserHasProfile).not.toHaveBeenCalled();
    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
  });

  it("refuses another member's row as unauthorized", async () => {
    mockSelectLimit.mockResolvedValue([{ ...ownedRow, userId: OTHER_USER_ID }]);

    const { deletePositionEntryForUser } = await import('./user-position-mutations');
    const result = await deletePositionEntryForUser(baseCoreParams);

    expect(result).toEqual({ error: 'unauthorized' });
    expect(mockTxUpdateWhere).not.toHaveBeenCalled();
  });
});
