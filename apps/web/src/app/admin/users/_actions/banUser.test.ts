import { revalidateTag } from 'next/cache';

import * as Sentry from '@sentry/nextjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cancelAllActiveSubscriptions } from '@/lib/billing/cancel-subscriptions';
import { EXP_LEADERBOARD_CACHE_TAG, LEADERBOARD_CACHE_TAG } from '@/lib/cache-tags';
import { whereThenReturning } from '@/lib/db/__test-support__/query-chain';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { getUserMock as mockGetUser } from '@/lib/supabase/__mocks__/server';

import { banUser } from './banUser';

const mockSelectFromWhere = vi.fn();
const mockUpdateSetWhere = vi.fn();
const mockUpdateUserById = vi.fn();
const mockInsertValues = vi.fn();
const mockTransaction = vi.fn();

vi.mock('@/lib/supabase/server');

vi.mock('@/lib/db', async () => {
  const { adminModerationDbMock } =
    await import('@/lib/db/__test-support__/admin-moderation-db-mock');

  return {
    ...adminModerationDbMock(() => ({
      selectFromWhere: mockSelectFromWhere,
      updateWhere: whereThenReturning(mockUpdateSetWhere),
      insertValues: mockInsertValues,
      transaction: mockTransaction,
    })),
    profiles: {
      ...(await actualDbSchema()),
      id: 'id',
      bannedAt: 'banned_at',
      updatedAt: 'updated_at',
    },
  };
});

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        updateUserById: mockUpdateUserById,
      },
    },
  }),
}));

vi.mock('@/lib/security/client-ip');

vi.mock('@/lib/billing/cancel-subscriptions', () => ({
  cancelAllActiveSubscriptions: vi.fn(),
}));

const notifyAdmins = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins }));

vi.mock('@sentry/nextjs');

const adminUserId = 'admin-00000000-0000-0000-0000-000000000001';
const targetUserId = 'target-00000000-0000-0000-0000-000000000001';

describe('banUser', () => {
  beforeEach(() => {
    // The rollback tests below queue a one-shot throw on `mockTransaction` and
    // then bypass it by replacing `db.transaction`, so the throw would
    // otherwise fire in whichever test calls the transaction next.
    mockTransaction.mockReset();
    vi.mocked(cancelAllActiveSubscriptions).mockReset().mockResolvedValue(undefined);
  });

  it('should return unauthorized when user is not authenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    const result = await banUser(targetUserId, 'spam');
    expect(result).toEqual({ error: 'unauthorized' });
  });

  it('should return unauthorized when user is not admin', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'user' }]);

    const result = await banUser(targetUserId, 'spam');
    expect(result).toEqual({ error: 'unauthorized' });
  });

  it('should return cannotBanSelf when admin tries to ban themselves', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);

    const result = await banUser(adminUserId, 'test');
    expect(result).toEqual({ error: 'cannotBanSelf' });
  });

  it('should return reasonRequired when reason is empty', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);

    const result = await banUser(targetUserId, '   ');
    expect(result).toEqual({ error: 'reasonRequired' });
  });

  it('should successfully ban a user', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
    mockUpdateUserById.mockResolvedValue({ error: null });

    const result = await banUser(targetUserId, 'Spamming');
    expect(result).toEqual({ success: true });
    expect(mockUpdateUserById).toHaveBeenCalledWith(targetUserId, {
      ban_duration: '876000h',
    });
  });

  it('purges the ranking caches, since a suspended account leaves the leaderboards', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
    mockUpdateUserById.mockResolvedValue({ error: null });

    await banUser(targetUserId, 'Cheating');

    expect(revalidateTag).toHaveBeenCalledWith(LEADERBOARD_CACHE_TAG, { expire: 0 });
    expect(revalidateTag).toHaveBeenCalledWith(EXP_LEADERBOARD_CACHE_TAG, { expire: 0 });
  });

  it('should return failedToBan if Supabase Auth ban fails without touching DB', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
    mockUpdateUserById.mockResolvedValue({ error: new Error('Auth error') });

    const result = await banUser(targetUserId, 'Spamming');
    expect(result).toEqual({ error: 'failedToBan' });
    // Auth is called first; on failure, no DB updates should happen
    expect(mockUpdateSetWhere).not.toHaveBeenCalled();
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('should return unauthorized when no userRole record exists', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([]);

    const result = await banUser(targetUserId, 'spam');
    expect(result).toEqual({ error: 'unauthorized' });
  });

  it('should return reasonRequired when reason is only whitespace after trim', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);

    const result = await banUser(targetUserId, '\t\n  ');
    expect(result).toEqual({ error: 'reasonRequired' });
  });

  it('should accept reason with special characters', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
    mockUpdateUserById.mockResolvedValue({ error: null });

    const result = await banUser(targetUserId, 'Spam <script>alert("xss")</script> & abuse');
    expect(result).toEqual({ success: true });
  });

  it('should return reasonTooLong when reason exceeds 1000 characters', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);

    const longReason = 'a'.repeat(1001);
    const result = await banUser(targetUserId, longReason);
    expect(result).toEqual({ error: 'reasonTooLong' });
    expect(mockUpdateUserById).not.toHaveBeenCalled();
  });

  it('should insert a moderation_actions record with correct fields on successful ban', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
    mockUpdateUserById.mockResolvedValue({ error: null });

    await banUser(targetUserId, 'Spamming');

    expect(mockInsertValues).toHaveBeenCalledWith({
      actorId: adminUserId,
      action: 'ban',
      targetType: 'user',
      targetId: targetUserId,
      reason: 'Spamming',
      ipAddress: '127.0.0.1',
    });
  });

  it('should NOT insert moderation_actions when Supabase Auth ban fails', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
    mockUpdateUserById.mockResolvedValue({ error: new Error('Auth error') });

    await banUser(targetUserId, 'Spamming');

    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('should trim the reason before storing in moderation_actions', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
    mockUpdateUserById.mockResolvedValue({ error: null });

    await banUser(targetUserId, '  Spamming  ');

    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: 'Spamming',
      })
    );
  });

  it('should use db.transaction to wrap profile update and audit log atomically', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
    mockUpdateUserById.mockResolvedValue({ error: null });

    await banUser(targetUserId, 'Spamming');

    expect(mockTransaction).toHaveBeenCalledTimes(1);
  });

  it('should rollback Auth ban when DB transaction fails', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
    // Auth ban succeeds
    mockUpdateUserById.mockResolvedValue({ error: null });
    // Make DB transaction fail
    mockTransaction.mockImplementationOnce(() => {
      throw new Error('DB transaction failed');
    });

    // Need to re-mock db.transaction to actually throw
    const { db } = await import('@/lib/db');
    const originalTransaction = db.transaction;
    db.transaction = vi.fn().mockRejectedValueOnce(new Error('DB transaction failed'));

    const result = await banUser(targetUserId, 'Spamming');

    expect(result).toEqual({ error: 'failedToBan' });
    // Auth ban was called first (succeeds), then DB fails, so Auth rollback (unban) should be called
    expect(mockUpdateUserById).toHaveBeenCalledTimes(2);
    expect(mockUpdateUserById).toHaveBeenNthCalledWith(1, targetUserId, {
      ban_duration: '876000h',
    });
    expect(mockUpdateUserById).toHaveBeenNthCalledWith(2, targetUserId, {
      ban_duration: 'none',
    });

    db.transaction = originalTransaction;
  });

  it('reports the failure to Sentry when the Supabase Auth ban fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
    const authError = new Error('Auth error');
    mockUpdateUserById.mockResolvedValue({ error: authError });

    await banUser(targetUserId, 'Spamming');

    expect(Sentry.captureException).toHaveBeenCalledWith(authError);
  });

  it('reports the failure to Sentry when the DB transaction fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
    mockUpdateUserById.mockResolvedValue({ error: null });

    const dbError = new Error('DB transaction failed');
    const { db } = await import('@/lib/db');
    const originalTransaction = db.transaction;
    db.transaction = vi.fn().mockRejectedValueOnce(dbError);

    const result = await banUser(targetUserId, 'Spamming');

    expect(result).toEqual({ error: 'failedToBan' });
    // The cause reaches Sentry before the rollback runs, so it survives even
    // when the rollback itself throws and replaces the propagating error.
    expect(Sentry.captureException).toHaveBeenCalledWith(dbError);

    db.transaction = originalTransaction;
  });

  it('does not lift the Auth ban in rollback when the user was already banned', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere
      .mockReturnValueOnce([{ role: 'admin' }])
      .mockReturnValueOnce([{ bannedAt: new Date('2024-01-01') }]);
    mockUpdateUserById.mockResolvedValue({ error: null });

    const { db } = await import('@/lib/db');
    const originalTransaction = db.transaction;
    db.transaction = vi.fn().mockRejectedValueOnce(new Error('DB transaction failed'));

    const result = await banUser(targetUserId, 'Spamming');

    expect(result).toEqual({ error: 'failedToBan' });
    // Only the ban itself reached Auth
    expect(mockUpdateUserById).toHaveBeenCalledTimes(1);
    expect(mockUpdateUserById).toHaveBeenCalledWith(targetUserId, {
      ban_duration: '876000h',
    });

    db.transaction = originalTransaction;
  });

  it('reports the rollback failure to Sentry when Supabase Auth returns an error for it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
    const rollbackError = new Error('Auth rollback failed');
    mockUpdateUserById
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: rollbackError });

    const { db } = await import('@/lib/db');
    const originalTransaction = db.transaction;
    db.transaction = vi.fn().mockRejectedValueOnce(new Error('DB transaction failed'));

    const result = await banUser(targetUserId, 'Spamming');

    expect(result).toEqual({ error: 'failedToBan' });
    expect(Sentry.captureException).toHaveBeenCalledWith(rollbackError);

    db.transaction = originalTransaction;
  });

  it('should throw when both DB transaction and Auth rollback fail (double failure)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
    mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
    // Auth ban succeeds first call, then rollback also fails on second call
    mockUpdateUserById
      .mockResolvedValueOnce({ error: null })
      .mockRejectedValueOnce(new Error('Auth rollback failed'));

    const { db } = await import('@/lib/db');
    const originalTransaction = db.transaction;
    db.transaction = vi.fn().mockRejectedValueOnce(new Error('DB transaction failed'));

    // The Auth rollback rejection will propagate as an unhandled error
    await expect(banUser(targetUserId, 'Spamming')).rejects.toThrow('Auth rollback failed');

    db.transaction = originalTransaction;
  });

  describe('subscription cancellation', () => {
    it("cancels the banned user's subscriptions once the ban has committed", async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
      mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
      mockUpdateUserById.mockResolvedValue({ error: null });

      const result = await banUser(targetUserId, 'Spamming');

      expect(result).toEqual({ success: true });
      expect(cancelAllActiveSubscriptions).toHaveBeenCalledWith(targetUserId);
      // The ban (audit insert) lands before Stripe is touched, so a Stripe
      // failure can never leave a paying user unbanned.
      const insertOrder = mockInsertValues.mock.invocationCallOrder[0];
      const cancelOrder = vi.mocked(cancelAllActiveSubscriptions).mock.invocationCallOrder[0];
      expect(insertOrder).toBeLessThan(cancelOrder);
    });

    it('does not touch Stripe when the Supabase Auth ban fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
      mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
      mockUpdateUserById.mockResolvedValue({ error: new Error('Auth error') });

      await banUser(targetUserId, 'Spamming');

      expect(cancelAllActiveSubscriptions).not.toHaveBeenCalled();
    });

    it('does not touch Stripe when the DB transaction fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
      mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
      mockUpdateUserById.mockResolvedValue({ error: null });
      const { db } = await import('@/lib/db');
      const originalTransaction = db.transaction;
      db.transaction = vi.fn().mockRejectedValueOnce(new Error('DB transaction failed'));

      await banUser(targetUserId, 'Spamming');

      expect(cancelAllActiveSubscriptions).not.toHaveBeenCalled();
      db.transaction = originalTransaction;
    });

    it('keeps the ban and reports bannedButSubscriptionNotCanceled when Stripe fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
      mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
      mockUpdateUserById.mockResolvedValue({ error: null });
      const stripeError = new Error('Stripe is down');
      vi.mocked(cancelAllActiveSubscriptions).mockRejectedValueOnce(stripeError);

      const result = await banUser(targetUserId, 'Spamming');

      expect(result).toEqual({ error: 'bannedButSubscriptionNotCanceled' });
      // No Auth rollback: the user stays banned, only the billing follow-up is
      // left to the operator.
      expect(mockUpdateUserById).toHaveBeenCalledTimes(1);
      expect(mockInsertValues).toHaveBeenCalledTimes(1);
      expect(Sentry.captureException).toHaveBeenCalledWith(stripeError);
      // The task outlives the on-screen message: it is in the admin inbox,
      // linked to the member whose subscription is still running.
      expect(notifyAdmins).toHaveBeenCalledTimes(1);
      expect(notifyAdmins.mock.calls[0]![1]).toEqual({
        kind: 'ban_subscription_not_canceled',
        target: { type: 'user', id: targetUserId },
      });
    });

    it('still reports bannedButSubscriptionNotCanceled when the inbox cannot be written either', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
      mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
      mockUpdateUserById.mockResolvedValue({ error: null });
      vi.mocked(cancelAllActiveSubscriptions).mockRejectedValueOnce(new Error('Stripe is down'));
      notifyAdmins.mockRejectedValueOnce(new Error('database is down'));

      expect(await banUser(targetUserId, 'Spamming')).toEqual({
        error: 'bannedButSubscriptionNotCanceled',
      });
    });

    it('writes nothing to the inbox when the subscription was cancelled', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: adminUserId } } });
      mockSelectFromWhere.mockReturnValue([{ role: 'admin' }]);
      mockUpdateUserById.mockResolvedValue({ error: null });

      expect(await banUser(targetUserId, 'Spamming')).toEqual({ success: true });
      expect(notifyAdmins).not.toHaveBeenCalled();
    });
  });
});
