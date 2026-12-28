import { revalidateTag } from 'next/cache';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  authenticateAndGuard as mockAuthenticateAndGuard,
  userHasProfile as mockUserHasProfile,
} from '@/lib/__mocks__/auth';
import { glossaryPositionsTag } from '@/lib/cache-tags';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { MODERATION_BLOCKED_ERROR, assertNotBlocked } from '@/lib/moderation/block';
import { createNotification } from '@/lib/notifications/notification';

const mockSelectLimit = vi.fn();
const mockInsertReturning = vi.fn();
const mockInsertValues = vi.fn();
const mockTxUpdate = vi.fn();
const mockGetRequestById = vi.fn();
const mockGetViewerPending = vi.fn();
const mockGetLinkedChunkIds = vi.fn();
const mockGetLinkedThemeIds = vi.fn();
const mockIsUniqueViolation = vi.fn();
const mockValidateAndDedupeTagIds = vi.fn();
const mockApplyAcceptedProposal = vi.fn();

vi.mock('@/lib/auth');

vi.mock('@/lib/legal/terms-acceptance');

vi.mock('@/lib/notifications/notification');

vi.mock('@/lib/db/extract-pg-error-code', () => ({
  isUniqueViolation: (err: unknown) => mockIsUniqueViolation(err),
}));

vi.mock('@/lib/positions/tag-validation', () => ({
  validateAndDedupeTagIds: (...args: unknown[]) => mockValidateAndDedupeTagIds(...args),
}));

vi.mock('./queries', () => ({
  getPositionEditRequestById: (id: string) => mockGetRequestById(id),
  getViewerPendingEditRequestForPosition: (positionId: string, viewerId: string | null) =>
    mockGetViewerPending(positionId, viewerId),
  getLinkedChunkIdsForPosition: (positionId: string) => mockGetLinkedChunkIds(positionId),
  getLinkedThemeIdsForPosition: (positionId: string) => mockGetLinkedThemeIds(positionId),
}));

vi.mock('./apply-position-edit-proposal', () => ({
  applyAcceptedPositionProposal: (...args: unknown[]) => mockApplyAcceptedProposal(...args),
}));

const mockListTermSlugs = vi.fn();
vi.mock('@/lib/glossary/position-term-slugs', () => ({
  listTermSlugsOfPosition: (...args: unknown[]) => mockListTermSlugs(...args),
}));

vi.mock('@/lib/moderation/block');

vi.mock('@/lib/security/rate-limit');

const POSITION_EDIT_REQUESTS_TABLE = { __table: 'position_edit_requests' };
const POSITIONS_TABLE = { __table: 'positions' };
const POSITION_CHUNKS_TABLE = { positionId: 'pc.position_id', chunkId: 'pc.chunk_id' };
const POSITION_THEMES_TABLE = { positionId: 'pt.position_id', termId: 'pt.term_id' };

/** The rows the resolving UPDATE matches: none once the request stopped being pending. */
let claimedRows: { id: string }[] = [{ id: 'claimed' }];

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
    insert: () => ({
      values: (values: unknown) => {
        mockInsertValues(values);
        return { returning: () => mockInsertReturning() };
      },
    }),
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        // The resolve path snapshots the live linked theme + chunk sets
        // before the update; the mock returns empty sets (no current links).
        select: () => ({ from: () => ({ where: () => Promise.resolve([]) }) }),
        update: (table: unknown) => ({
          set: (values: unknown) => ({
            where: (...args: unknown[]) => {
              if (table === POSITION_EDIT_REQUESTS_TABLE) {
                mockTxUpdate({ values, where: args });
                return { returning: async () => claimedRows };
              }
            },
          }),
        }),
        execute: vi.fn().mockResolvedValue(undefined),
      };
      return fn(tx);
    },
  },
  positionEditRequests: POSITION_EDIT_REQUESTS_TABLE,
  positions: POSITIONS_TABLE,
  positionChunks: POSITION_CHUNKS_TABLE,
  positionThemes: POSITION_THEMES_TABLE,
}));

const PROPOSER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OWNER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OTHER_USER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const POSITION_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const REQUEST_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const CHUNK_A = '11111111-1111-4111-8111-111111111111';
const CHUNK_B = '22222222-2222-4222-8222-222222222222';
const THEME_A = '44444444-4444-4444-8444-444444444444';

function mockPosition(overrides: Partial<Record<string, unknown>> = {}) {
  mockSelectLimit.mockResolvedValue([
    { id: POSITION_ID, userId: OWNER_ID, type: 'memory', deletedAt: null, ...overrides },
  ]);
}

// Loaded once at module scope rather than inside each `it`: pulling this
// graph costs a few hundred milliseconds, and inside a test body that cost is
// charged to vitest's 5s `testTimeout`, which the first test can cross when
// the suite is competing for CPU. Later tests hit the module cache, so the
// symptom is one flaky test rather than a slow file. The `vi.mock` calls
// above are hoisted over this statement, so the load needs no per-test setup.
const {
  submitPositionEditRequestEntry,
  acceptPositionEditRequestEntry,
  rejectPositionEditRequestEntry,
  withdrawPositionEditRequestEntry,
} = await import('./mutations');

beforeEach(() => {
  mockListTermSlugs.mockResolvedValue([]);
});

describe('submitPositionEditRequestEntry', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: PROPOSER_ID } });
    mockInsertReturning.mockResolvedValue([{ id: REQUEST_ID }]);
    mockGetViewerPending.mockResolvedValue(null);
    mockGetLinkedChunkIds.mockResolvedValue([]); // empty current links
    mockGetLinkedThemeIds.mockResolvedValue([]);
    mockIsUniqueViolation.mockReturnValue(false);
    mockValidateAndDedupeTagIds.mockResolvedValue({
      ok: true,
      deduped: { themeIds: [], chunkIds: [CHUNK_A] },
    });
  });

  it('propagates signInRequired from the guard', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });
    const result = await submitPositionEditRequestEntry({
      positionId: POSITION_ID,
      payload: { proposedThemeIds: [], proposedChunkIds: [CHUNK_A] },
    });
    expect(result).toEqual({ error: 'signInRequired' });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('rejects a provisional proposer with profileRequired before the suggestion lands', async () => {
    mockUserHasProfile.mockResolvedValueOnce(false);
    const result = await submitPositionEditRequestEntry({
      positionId: POSITION_ID,
      payload: { proposedThemeIds: [], proposedChunkIds: [CHUNK_A] },
    });
    expect(result).toEqual({ error: 'profileRequired' });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('refuses a proposer who has not accepted the current terms and writes nothing', async () => {
    vi.mocked(requireCurrentTermsAcceptance).mockResolvedValueOnce({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
    const result = await submitPositionEditRequestEntry({
      positionId: POSITION_ID,
      payload: { proposedThemeIds: [], proposedChunkIds: [CHUNK_A] },
    });
    expect(result).toEqual({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
    expect(requireCurrentTermsAcceptance).toHaveBeenCalledWith(PROPOSER_ID);
    expect(mockSelectLimit).not.toHaveBeenCalled();
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('returns notFound for a malformed positionId', async () => {
    const result = await submitPositionEditRequestEntry({
      positionId: 'nope',
      payload: { proposedThemeIds: [], proposedChunkIds: [CHUNK_A] },
    });
    expect(result).toEqual({ error: 'notFound' });
  });

  it('returns notFound when the position is soft-deleted', async () => {
    mockPosition({ deletedAt: new Date() });
    const result = await submitPositionEditRequestEntry({
      positionId: POSITION_ID,
      payload: { proposedThemeIds: [], proposedChunkIds: [CHUNK_A] },
    });
    expect(result).toEqual({ error: 'notFound' });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('returns ownerCannotPropose when the proposer owns the position', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: OWNER_ID } });
    mockPosition();
    const result = await submitPositionEditRequestEntry({
      positionId: POSITION_ID,
      payload: { proposedThemeIds: [], proposedChunkIds: [CHUNK_A] },
    });
    expect(result).toEqual({ error: 'ownerCannotPropose' });
  });

  it('rejects the suggestion when a block exists in either direction', async () => {
    mockPosition();
    vi.mocked(assertNotBlocked).mockResolvedValueOnce({ error: MODERATION_BLOCKED_ERROR });
    const result = await submitPositionEditRequestEntry({
      positionId: POSITION_ID,
      payload: { proposedThemeIds: [], proposedChunkIds: [CHUNK_A] },
    });
    expect(result).toEqual({ error: MODERATION_BLOCKED_ERROR });
    expect(assertNotBlocked).toHaveBeenCalledWith(PROPOSER_ID, OWNER_ID);
    // The owner's notification is suppressed centrally either way; what this
    // guard adds is keeping the row out of their suggestion list.
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('returns alreadyHasPending when the viewer already has a pending request', async () => {
    mockPosition();
    mockGetViewerPending.mockResolvedValue('existing-id');
    const result = await submitPositionEditRequestEntry({
      positionId: POSITION_ID,
      payload: { proposedThemeIds: [], proposedChunkIds: [CHUNK_A] },
    });
    expect(result).toEqual({ error: 'alreadyHasPending' });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('returns nothingToAdd when every proposed tag is already linked', async () => {
    mockPosition();
    mockGetLinkedChunkIds.mockResolvedValue([CHUNK_A]);
    mockGetLinkedThemeIds.mockResolvedValue([THEME_A]);
    const result = await submitPositionEditRequestEntry({
      positionId: POSITION_ID,
      payload: { proposedThemeIds: [THEME_A], proposedChunkIds: [CHUNK_A] },
    });
    expect(result).toEqual({ error: 'nothingToAdd' });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('returns invalidChunk when a proposed chunk is not published / available', async () => {
    mockPosition();
    mockValidateAndDedupeTagIds.mockResolvedValue({ ok: false, error: 'invalidChunk' });
    const result = await submitPositionEditRequestEntry({
      positionId: POSITION_ID,
      payload: { proposedThemeIds: [], proposedChunkIds: [CHUNK_A] },
    });
    expect(result).toEqual({ error: 'invalidChunk' });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('propagates invalidTheme when a proposed theme is not theme-eligible', async () => {
    mockPosition();
    mockValidateAndDedupeTagIds.mockResolvedValue({ ok: false, error: 'invalidTheme' });
    const result = await submitPositionEditRequestEntry({
      positionId: POSITION_ID,
      payload: { proposedThemeIds: [THEME_A], proposedChunkIds: [] },
    });
    expect(result).toEqual({ error: 'invalidTheme' });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('re-asserts both tag kinds against the live catalogs before inserting', async () => {
    mockPosition();
    await submitPositionEditRequestEntry({
      positionId: POSITION_ID,
      payload: { proposedThemeIds: [THEME_A], proposedChunkIds: [CHUNK_A] },
    });
    expect(mockValidateAndDedupeTagIds).toHaveBeenCalledWith(
      { themeIds: [THEME_A], chunkIds: [CHUNK_A] },
      { requirePublishedChunks: true }
    );
  });

  it('inserts a theme-only proposal', async () => {
    mockPosition();
    const result = await submitPositionEditRequestEntry({
      positionId: POSITION_ID,
      payload: { proposedThemeIds: [THEME_A], proposedChunkIds: [] },
    });
    expect(result).toEqual({ success: true, id: REQUEST_ID });
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({ proposedThemeIds: [THEME_A], proposedChunkIds: [] })
    );
  });

  it('translates a 23505 unique violation on INSERT to alreadyHasPending', async () => {
    mockPosition();
    mockInsertReturning.mockRejectedValueOnce(new Error('duplicate key value'));
    mockIsUniqueViolation.mockReturnValue(true);
    const result = await submitPositionEditRequestEntry({
      positionId: POSITION_ID,
      payload: { proposedThemeIds: [], proposedChunkIds: [CHUNK_A] },
    });
    expect(result).toEqual({ error: 'alreadyHasPending' });
  });

  it('inserts the proposed tags and notifies the owner with positionType metadata', async () => {
    mockPosition();
    const result = await submitPositionEditRequestEntry({
      positionId: POSITION_ID,
      payload: {
        proposedThemeIds: [THEME_A],
        proposedChunkIds: [CHUNK_A],
        comment: 'add the battery',
      },
    });
    expect(result).toEqual({ success: true, id: REQUEST_ID });
    expect(mockInsertValues).toHaveBeenCalledWith({
      positionId: POSITION_ID,
      proposerId: PROPOSER_ID,
      proposedThemeIds: [THEME_A],
      proposedChunkIds: [CHUNK_A],
      comment: 'add the battery',
    });
    expect(vi.mocked(createNotification)).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OWNER_ID,
        actorId: PROPOSER_ID,
        type: 'position_edit_request_submitted',
        metadata: { positionId: POSITION_ID, positionType: 'memory' },
      })
    );
  });
});

describe('acceptPositionEditRequestEntry', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: OWNER_ID } });
  });

  it('refuses acceptance before changing the request or public content', async () => {
    mockGetRequestById.mockResolvedValue({
      id: REQUEST_ID,
      positionId: POSITION_ID,
      proposerId: PROPOSER_ID,
      status: 'pending',
    });
    mockPosition();
    vi.mocked(requireCurrentTermsAcceptance).mockResolvedValueOnce({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
    expect(await acceptPositionEditRequestEntry(REQUEST_ID)).toEqual({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
    expect(mockTxUpdate).not.toHaveBeenCalled();
    expect(mockApplyAcceptedProposal).not.toHaveBeenCalled();
  });

  it('rejects when the caller is not the position owner', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: OTHER_USER_ID } });
    mockGetRequestById.mockResolvedValue({
      id: REQUEST_ID,
      positionId: POSITION_ID,
      proposerId: PROPOSER_ID,
      proposedChunkIds: [CHUNK_A],
      status: 'pending',
    });
    mockPosition();
    const result = await acceptPositionEditRequestEntry(REQUEST_ID);
    expect(result).toEqual({ error: 'unauthorized' });
    expect(mockTxUpdate).not.toHaveBeenCalled();
    expect(mockApplyAcceptedProposal).not.toHaveBeenCalled();
  });

  it('rejects when the request is already resolved', async () => {
    mockGetRequestById.mockResolvedValue({
      id: REQUEST_ID,
      positionId: POSITION_ID,
      proposerId: PROPOSER_ID,
      proposedChunkIds: [CHUNK_A],
      status: 'accepted',
    });
    const result = await acceptPositionEditRequestEntry(REQUEST_ID);
    expect(result).toEqual({ error: 'alreadyResolved' });
    expect(mockTxUpdate).not.toHaveBeenCalled();
  });

  it('marks accepted, applies the proposed tags, and notifies the proposer', async () => {
    mockGetRequestById.mockResolvedValue({
      id: REQUEST_ID,
      positionId: POSITION_ID,
      proposerId: PROPOSER_ID,
      proposedThemeIds: [THEME_A],
      proposedChunkIds: [CHUNK_A, CHUNK_B],
      status: 'pending',
    });
    mockPosition();
    const result = await acceptPositionEditRequestEntry(REQUEST_ID);
    expect(result).toEqual({ success: true });
    expect(mockTxUpdate).toHaveBeenCalledTimes(1);
    const reqUpdate = mockTxUpdate.mock.calls[0][0] as { values: Record<string, unknown> };
    expect(reqUpdate.values).toMatchObject({
      status: 'accepted',
      resolverId: OWNER_ID,
      // The live linked sets are snapshotted onto the row at resolution time
      // (empty here per the tx.select mock).
      resolvedBaseThemeIds: [],
      resolvedBaseChunkIds: [],
    });
    expect(mockApplyAcceptedProposal).toHaveBeenCalledTimes(1);
    // The same snapshot is handed to the apply helper as its
    // "already linked" filter rather than being re-queried.
    expect(mockApplyAcceptedProposal).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ proposedThemeIds: [THEME_A] }),
      { baseThemeIds: [], baseChunkIds: [] },
      POSITION_ID,
      OWNER_ID
    );
    expect(vi.mocked(createNotification)).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: PROPOSER_ID,
        actorId: OWNER_ID,
        type: 'position_edit_request_accepted',
        metadata: { positionId: POSITION_ID, positionType: 'memory' },
      })
    );
  });

  it('expires the glossary pages of the terms it links', async () => {
    mockGetRequestById.mockResolvedValue({
      id: REQUEST_ID,
      positionId: POSITION_ID,
      proposerId: PROPOSER_ID,
      proposedThemeIds: [THEME_A],
      proposedChunkIds: [],
      status: 'pending',
    });
    mockPosition();
    mockListTermSlugs.mockResolvedValue(['fork']);

    await acceptPositionEditRequestEntry(REQUEST_ID);

    expect(mockListTermSlugs).toHaveBeenCalledWith({ themeIds: [THEME_A] });
    expect(vi.mocked(revalidateTag).mock.calls).toEqual([
      [glossaryPositionsTag('fork'), { expire: 0 }],
    ]);
  });
});

describe('rejectPositionEditRequestEntry', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: OWNER_ID } });
  });

  it('marks rejected without applying the proposal or notifying', async () => {
    mockGetRequestById.mockResolvedValue({
      id: REQUEST_ID,
      positionId: POSITION_ID,
      proposerId: PROPOSER_ID,
      proposedChunkIds: [CHUNK_A],
      status: 'pending',
    });
    mockPosition();
    const result = await rejectPositionEditRequestEntry(REQUEST_ID);
    expect(result).toEqual({ success: true });
    const reqUpdate = mockTxUpdate.mock.calls[0][0] as { values: Record<string, unknown> };
    expect(reqUpdate.values).toMatchObject({ status: 'rejected' });
    expect(mockApplyAcceptedProposal).not.toHaveBeenCalled();
    expect(vi.mocked(createNotification)).not.toHaveBeenCalled();
  });
});

describe('withdrawPositionEditRequestEntry', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: PROPOSER_ID } });
  });

  it('rejects when the caller is not the proposer', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: OTHER_USER_ID } });
    mockGetRequestById.mockResolvedValue({
      id: REQUEST_ID,
      positionId: POSITION_ID,
      proposerId: PROPOSER_ID,
      proposedChunkIds: [CHUNK_A],
      status: 'pending',
    });
    mockPosition();
    const result = await withdrawPositionEditRequestEntry(REQUEST_ID);
    expect(result).toEqual({ error: 'unauthorized' });
    expect(mockTxUpdate).not.toHaveBeenCalled();
  });

  it('marks withdrawn for the proposer without notifying the owner', async () => {
    mockGetRequestById.mockResolvedValue({
      id: REQUEST_ID,
      positionId: POSITION_ID,
      proposerId: PROPOSER_ID,
      proposedChunkIds: [CHUNK_A],
      status: 'pending',
    });
    mockPosition();
    const result = await withdrawPositionEditRequestEntry(REQUEST_ID);
    expect(result).toEqual({ success: true });
    const reqUpdate = mockTxUpdate.mock.calls[0][0] as { values: Record<string, unknown> };
    expect(reqUpdate.values).toMatchObject({ status: 'withdrawn', resolverId: PROPOSER_ID });
    expect(mockApplyAcceptedProposal).not.toHaveBeenCalled();
    expect(vi.mocked(createNotification)).not.toHaveBeenCalled();
  });
});

describe('a request that stopped being pending after it was read', () => {
  beforeEach(() => {
    claimedRows = [];
    mockGetRequestById.mockResolvedValue({
      id: REQUEST_ID,
      positionId: POSITION_ID,
      proposerId: PROPOSER_ID,
      proposedThemeIds: [THEME_A],
      proposedChunkIds: [CHUNK_A],
      status: 'pending',
    });
    mockPosition();
  });

  afterEach(() => {
    claimedRows = [{ id: 'claimed' }];
  });

  it.each([
    { action: 'accept', resolve: acceptPositionEditRequestEntry, userId: OWNER_ID },
    { action: 'reject', resolve: rejectPositionEditRequestEntry, userId: OWNER_ID },
    { action: 'withdraw', resolve: withdrawPositionEditRequestEntry, userId: PROPOSER_ID },
  ])(
    'answers alreadyResolved to $action, applying and notifying nothing',
    async ({ resolve, userId }) => {
      mockAuthenticateAndGuard.mockResolvedValue({ user: { id: userId } });

      expect(await resolve(REQUEST_ID)).toEqual({ error: 'alreadyResolved' });
      expect(mockTxUpdate).toHaveBeenCalledTimes(1);
      expect(mockApplyAcceptedProposal).not.toHaveBeenCalled();
      expect(vi.mocked(createNotification)).not.toHaveBeenCalled();
    }
  );
});
