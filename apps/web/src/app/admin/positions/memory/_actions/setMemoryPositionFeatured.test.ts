import { revalidatePath, revalidateTag } from 'next/cache';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { whereThenLimit } from '@/lib/db/__test-support__/query-chain';
import { getUserMock as mockGetUser } from '@/lib/supabase/__mocks__/server';

import { setMemoryPositionFeatured } from './setMemoryPositionFeatured';

const mockSelectFromWhere = vi.fn();
const mockInsertValues = vi.fn();
const mockFeaturedInsertReturning = vi.fn();
const mockDeleteWhere = vi.fn();
const mockDeleteReturning = vi.fn();
const mockTransaction = vi.fn();

vi.mock('@/lib/supabase/server');

vi.mock('@/lib/security/client-ip');

vi.mock('@/lib/db', () => {
  const makeDbOps = () => ({
    select: () => ({
      from: () => ({
        where: whereThenLimit(mockSelectFromWhere),
      }),
    }),
    // The featured-pool insert chains `.onConflictDoNothing().returning()`;
    // the moderation-audit insert terminates at `.values()` (awaiting the
    // returned plain object resolves to itself, mimicking Drizzle's thenable
    // query builder).
    insert: () => ({
      values: (...args: unknown[]) => {
        mockInsertValues(...args);
        return {
          onConflictDoNothing: () => ({
            returning: () => mockFeaturedInsertReturning(),
          }),
        };
      },
    }),
    delete: () => ({
      where: (...args: unknown[]) => {
        mockDeleteWhere(...args);
        return { returning: () => mockDeleteReturning() };
      },
    }),
  });

  return {
    db: {
      ...makeDbOps(),
      transaction: async (fn: (tx: ReturnType<typeof makeDbOps>) => Promise<void>) => {
        mockTransaction();
        return fn(makeDbOps());
      },
    },
    positions: {
      id: 'id',
      userId: 'user_id',
      type: 'type',
      title: 'title',
      deletedAt: 'deleted_at',
    },
    featuredMemoryPositions: {
      positionId: 'position_id',
    },
    userRoles: { userId: 'user_id' },
    moderationActions: {
      actorId: 'actor_id',
      action: 'action',
      targetType: 'target_type',
      targetId: 'target_id',
      reason: 'reason',
      metadata: 'metadata',
      ipAddress: 'ip_address',
    },
  };
});

const adminUserId = 'admin-00000000-0000-0000-0000-000000000001';
const authorUserId = 'author-00000000-0000-0000-0000-000000000001';
const testPositionId = 'pos-00000000-0000-0000-0000-000000000001';

const samplePosition = {
  id: testPositionId,
  title: 'Lucena',
  userId: authorUserId,
};

function setupAdminWithPosition() {
  mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
  // 1st call: userRoles → admin; 2nd call: positions → sample position
  mockSelectFromWhere
    .mockReturnValueOnce([{ role: 'admin' }])
    .mockReturnValueOnce([samplePosition]);
}

// The shared core is covered in full by setPuzzleFeatured.test.ts; these
// cases pin what differs for position memory: its pool, its audit actions,
// its admin path, and no Daily Puzzle cache tag.
describe('setMemoryPositionFeatured', () => {
  beforeEach(() => {
    mockFeaturedInsertReturning.mockReturnValue([{ positionId: testPositionId }]);
    mockDeleteReturning.mockReturnValue([{ positionId: testPositionId }]);
  });

  it('should report a missing position-memory problem without writing', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValueOnce([{ role: 'admin' }]).mockReturnValueOnce([]);

    const result = await setMemoryPositionFeatured(testPositionId, true);
    expect(result).toEqual({ error: 'Position not found' });
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it('should add the position and insert a feature_memory_position audit row', async () => {
    setupAdminWithPosition();

    const result = await setMemoryPositionFeatured(testPositionId, true);
    expect(result).toEqual({ success: true });
    expect(mockInsertValues).toHaveBeenNthCalledWith(1, { positionId: testPositionId });
    expect(mockInsertValues).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ action: 'feature_memory_position', targetId: testPositionId })
    );
  });

  it('should remove the position and insert an unfeature_memory_position audit row', async () => {
    setupAdminWithPosition();

    const result = await setMemoryPositionFeatured(testPositionId, false);
    expect(result).toEqual({ success: true });
    expect(mockDeleteWhere).toHaveBeenCalledTimes(1);
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'unfeature_memory_position' })
    );
  });

  it('should revalidate its admin list and not the Daily Puzzle tag', async () => {
    setupAdminWithPosition();

    await setMemoryPositionFeatured(testPositionId, true);
    expect(revalidatePath).toHaveBeenCalledWith('/admin/positions/memory');
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
