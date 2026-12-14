import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  authenticateAndGuard as mockAuthenticateAndGuard,
  isAuthUnavailable as mockIsAuthUnavailable,
  userHasProfile as mockUserHasProfile,
} from '@/lib/__mocks__/auth';
import { MOCK_VISITOR_HASH } from '@/lib/likes/__mocks__/visitor';

const mockToggleByInsert = vi.fn();
const mockCountRows = vi.fn();
const mockAssertNotBlocked = vi.fn();
const mockCreateNotification = vi.fn();
const mockLogActivityEvent = vi.fn();
const mockFetchOwner = vi.fn();
const mockInsertValues = vi.fn();
const mockDeleteWhere = vi.fn();

vi.mock('@/lib/auth');
vi.mock('@/lib/likes/visitor');

vi.mock('@/lib/security/rate-limit-ip', () => ({
  guardByIpRateLimit: async () => null,
}));

vi.mock('./toggle-by-insert', () => ({
  toggleByInsert: (...args: unknown[]) => mockToggleByInsert(...args),
}));

vi.mock('@/lib/db/list-query', () => ({
  countRows: (...args: unknown[]) => mockCountRows(...args),
}));

vi.mock('@/lib/moderation/block', () => ({
  assertNotBlocked: (...args: unknown[]) => mockAssertNotBlocked(...args),
}));

vi.mock('@/lib/notifications/notification', () => ({
  createNotification: (...args: unknown[]) => mockCreateNotification(...args),
}));

vi.mock('@/lib/users/activity-log', () => ({
  logActivityEvent: (...args: unknown[]) => mockLogActivityEvent(...args),
}));

vi.mock('./index', () => ({
  db: {
    insert: () => ({ values: (row: unknown) => mockInsertValues(row) }),
    delete: () => ({ where: (condition: unknown) => mockDeleteWhere(condition) }),
  },
  likes: {
    userId: 'user_id',
    visitorHash: 'visitor_hash',
    targetType: 'target_type',
    targetId: 'target_id',
  },
}));

// `eq` / `and` record their operands so a test can see which column the
// DELETE matched the liker on.
vi.mock('drizzle-orm', () => ({
  eq: (column: unknown, value: unknown) => ({ eq: [column, value] }),
  and: (...conditions: unknown[]) => ({ and: conditions }),
}));

/** Run the insert and delete callbacks `toggleByInsert` was handed. */
async function runToggleCallbacks() {
  const [insert, remove] = mockToggleByInsert.mock.calls[0] as [
    () => Promise<unknown>,
    () => Promise<unknown>,
  ];
  await insert();
  await remove();
}

const TEST_USER_ID = 'user-00000000-0000-0000-0000-000000000001';
const TARGET_OWNER_ID = 'user-00000000-0000-0000-0000-000000000002';
const TARGET_ID = '11111111-2222-3333-4444-555555555555';

const baseParams = {
  id: TARGET_ID,
  fieldName: 'chunkId',
  targetType: 'chunk',
  fetchOwner: (id: string) => mockFetchOwner(id),
  notificationMeta: () => ({}),
};

describe('performEntityToggleLike', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: TEST_USER_ID } });
    mockFetchOwner.mockResolvedValue({ userId: TARGET_OWNER_ID, extra: undefined });
    mockAssertNotBlocked.mockResolvedValue(null);
    mockToggleByInsert.mockResolvedValue(true);
    mockCountRows.mockResolvedValue(1);
  });

  it('answers signInRequired, writing nothing, while the Auth server is unreachable', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });
    mockIsAuthUnavailable.mockResolvedValueOnce(true);

    const { performEntityToggleLike } = await import('./like-actions');
    const result = await performEntityToggleLike(baseParams);

    expect(result).toEqual({ error: 'signInRequired' });
    expect(mockToggleByInsert).not.toHaveBeenCalled();
  });

  it('rejects a provisional liker with profileRequired before the like lands', async () => {
    mockUserHasProfile.mockResolvedValueOnce(false);

    const { performEntityToggleLike } = await import('./like-actions');
    const result = await performEntityToggleLike(baseParams);

    // A like names its author in the owner's notification, so it must not be
    // written by a user with no profile row to name them.
    expect(result).toEqual({ error: 'profileRequired' });
    expect(mockToggleByInsert).not.toHaveBeenCalled();
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it('rejects a malformed target id before touching auth', async () => {
    const { performEntityToggleLike } = await import('./like-actions');
    const result = await performEntityToggleLike({ ...baseParams, id: 'not-a-uuid' });

    expect(result).toEqual({ error: 'invalidChunkId' });
    expect(mockAuthenticateAndGuard).not.toHaveBeenCalled();
  });

  it('still records a like when the owner lookup finds nothing, by default', async () => {
    // Soft-deleted or anonymised content keeps its row, so the like stays
    // findable; only the notification has nobody to go to.
    mockFetchOwner.mockResolvedValue(null);

    const { performEntityToggleLike } = await import('./like-actions');
    const result = await performEntityToggleLike(baseParams);

    expect(result).toEqual({ liked: true, likeCount: 1 });
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it('refuses a missing target with notFound when asked to, after the guard', async () => {
    mockFetchOwner.mockResolvedValue(null);

    const { performEntityToggleLike } = await import('./like-actions');
    const result = await performEntityToggleLike({ ...baseParams, missingTarget: 'reject' });

    expect(result).toEqual({ error: 'notFound' });
    expect(mockToggleByInsert).not.toHaveBeenCalled();
    // The guard ran first: a signed-out caller must not reach the lookup.
    expect(mockAuthenticateAndGuard).toHaveBeenCalled();
  });

  it('does not reach the owner lookup when the guard refuses', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'rateLimited' });

    const { performEntityToggleLike } = await import('./like-actions');
    await performEntityToggleLike({ ...baseParams, missingTarget: 'reject' });

    expect(mockFetchOwner).not.toHaveBeenCalled();
  });

  it('toggles the like and reports the new count for a registered member', async () => {
    const { performEntityToggleLike } = await import('./like-actions');
    const result = await performEntityToggleLike(baseParams);

    expect(result).toEqual({ liked: true, likeCount: 1 });
    expect(mockToggleByInsert).toHaveBeenCalled();
  });

  it('notifies the owner, checks blocks and logs the activity for a member', async () => {
    const { performEntityToggleLike } = await import('./like-actions');
    await performEntityToggleLike(baseParams);

    expect(mockAssertNotBlocked).toHaveBeenCalledWith(TEST_USER_ID, TARGET_OWNER_ID);
    expect(mockCreateNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: TARGET_OWNER_ID, actorId: TEST_USER_ID, type: 'like' })
    );
    expect(mockLogActivityEvent).toHaveBeenCalledWith(
      expect.objectContaining({ userId: TEST_USER_ID, action: 'like' })
    );
  });

  describe('for a signed-out visitor', () => {
    beforeEach(() => {
      mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });
    });

    it('records the like under the visitor hash and reports the new count', async () => {
      const { performEntityToggleLike } = await import('./like-actions');
      const result = await performEntityToggleLike(baseParams);

      expect(result).toEqual({ liked: true, likeCount: 1 });
      await runToggleCallbacks();
      expect(mockInsertValues).toHaveBeenCalledWith({
        visitorHash: MOCK_VISITOR_HASH,
        targetType: 'chunk',
        targetId: TARGET_ID,
      });
      expect(mockDeleteWhere).toHaveBeenCalledWith({
        and: [
          { eq: ['visitor_hash', MOCK_VISITOR_HASH] },
          { eq: ['target_type', 'chunk'] },
          { eq: ['target_id', TARGET_ID] },
        ],
      });
    });

    it('sends no notification, runs no block check and writes no activity log', async () => {
      const { performEntityToggleLike } = await import('./like-actions');
      await performEntityToggleLike(baseParams);

      expect(mockCreateNotification).not.toHaveBeenCalled();
      expect(mockAssertNotBlocked).not.toHaveBeenCalled();
      expect(mockLogActivityEvent).not.toHaveBeenCalled();
    });

    it('is refused a missing target with notFound when asked to, like a member', async () => {
      mockFetchOwner.mockResolvedValue(null);

      const { performEntityToggleLike } = await import('./like-actions');
      const result = await performEntityToggleLike({ ...baseParams, missingTarget: 'reject' });

      expect(result).toEqual({ error: 'notFound' });
      expect(mockToggleByInsert).not.toHaveBeenCalled();
    });
  });
});

describe('toggleEntityLikeForUser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchOwner.mockResolvedValue({ userId: TARGET_OWNER_ID, extra: undefined });
    mockAssertNotBlocked.mockResolvedValue(null);
    mockToggleByInsert.mockResolvedValue(true);
    mockCountRows.mockResolvedValue(1);
  });

  it('likes as the given member: keyed by user id, block-checked, notified and logged', async () => {
    const { toggleEntityLikeForUser } = await import('./like-actions');
    const result = await toggleEntityLikeForUser(TEST_USER_ID, baseParams);

    expect(result).toEqual({ liked: true, likeCount: 1 });
    await runToggleCallbacks();
    expect(mockInsertValues).toHaveBeenCalledWith({
      userId: TEST_USER_ID,
      targetType: 'chunk',
      targetId: TARGET_ID,
    });
    expect(mockDeleteWhere).toHaveBeenCalledWith({
      and: [
        { eq: ['user_id', TEST_USER_ID] },
        { eq: ['target_type', 'chunk'] },
        { eq: ['target_id', TARGET_ID] },
      ],
    });
    expect(mockAssertNotBlocked).toHaveBeenCalledWith(TEST_USER_ID, TARGET_OWNER_ID);
    expect(mockCreateNotification).toHaveBeenCalled();
    expect(mockLogActivityEvent).toHaveBeenCalled();
    // Bearer-token callers have already authenticated: no cookie guard runs.
    expect(mockAuthenticateAndGuard).not.toHaveBeenCalled();
  });

  it('answers a block without toggling', async () => {
    mockAssertNotBlocked.mockResolvedValue({ error: 'blocked' });

    const { toggleEntityLikeForUser } = await import('./like-actions');
    const result = await toggleEntityLikeForUser(TEST_USER_ID, baseParams);

    expect(result).toEqual({ error: 'blocked' });
    expect(mockToggleByInsert).not.toHaveBeenCalled();
  });
});
