import { revalidateTag } from 'next/cache';

import { captureMessage } from '@sentry/nextjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { subscriptionStatusTag } from '@/lib/cache-tags';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

import { cancelAllActiveSubscriptions } from './cancel-subscriptions';

const mockSelectWhere = vi.fn();
const mockUpdateSet = vi.fn();
const mockUpdateWhere = vi.fn().mockResolvedValue(undefined);

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: () => ({
      from: () => ({
        where: (...args: unknown[]) => mockSelectWhere(...args),
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => {
        mockUpdateSet(values);
        return { where: () => mockUpdateWhere() };
      },
    }),
  },
}));

const mockCancel = vi.fn();
vi.mock('@/lib/billing/stripe', () => ({
  getStripe: () => ({ subscriptions: { cancel: mockCancel } }),
}));

const mockCaptureMessage = vi.mocked(captureMessage);
vi.mock('@sentry/nextjs');

const testUserId = 'user-id-00000000-0000-0000-0000-000000000001';

describe('cancelAllActiveSubscriptions', () => {
  beforeEach(() => {
    mockUpdateWhere.mockResolvedValue(undefined);
    mockCancel.mockResolvedValue(undefined);
  });

  it('immediately cancels an active subscription and marks the DB row canceled', async () => {
    mockSelectWhere.mockResolvedValue([
      { id: 'row-1', stripeSubscriptionId: 'sub_1', status: 'active' },
    ]);

    await cancelAllActiveSubscriptions(testUserId);

    expect(mockCancel).toHaveBeenCalledWith('sub_1');

    const values = mockUpdateSet.mock.calls[0][0];
    expect(values.status).toBe('canceled');
    expect(values.updatedAt).toBeInstanceOf(Date);
  });

  it('clears cancelAt rather than stamping it with the cancellation time', async () => {
    mockSelectWhere.mockResolvedValue([
      { id: 'row-1', stripeSubscriptionId: 'sub_1', status: 'active' },
    ]);

    await cancelAllActiveSubscriptions(testUserId);

    // `cancelAt` means "a cancellation is scheduled for this moment", which the
    // /mypage subscription card renders as "access until <date>". A terminated
    // subscription has nothing scheduled, so it must be null — a timestamp here
    // would make the dead row read as permanently about to cancel.
    expect(mockUpdateSet.mock.calls[0][0].cancelAt).toBeNull();
  });

  it('writes exactly the columns and values handleSubscriptionDeleted writes', async () => {
    mockSelectWhere.mockResolvedValue([
      { id: 'row-1', stripeSubscriptionId: 'sub_1', status: 'active' },
    ]);

    await cancelAllActiveSubscriptions(testUserId);

    // Cancelling through Stripe always emits `customer.subscription.deleted`, so
    // the webhook write normally lands on top of this one. The two are only
    // idempotent while this exact shape matches the one asserted for
    // `handleSubscriptionDeleted` in stripe-webhook-handlers.test.ts.
    expect(mockUpdateSet).toHaveBeenCalledWith({
      status: 'canceled',
      cancelAt: null,
      updatedAt: expect.any(Date),
    });
  });

  it("expires the user's cached subscription answer after marking the row canceled", async () => {
    mockSelectWhere.mockResolvedValue([
      { id: 'row-1', stripeSubscriptionId: 'sub_1', status: 'active' },
    ]);

    await cancelAllActiveSubscriptions(testUserId);

    // `hasActiveSubscription` serves its answer from a per-user cache, so a
    // mirror write that leaves the tag alone keeps the banned or deleted user
    // subscribed until the cache's own lifetime runs out. The expiry has to come
    // after the write, or a read in between re-caches the old `true`.
    expect(revalidateTag).toHaveBeenCalledWith(subscriptionStatusTag(testUserId), { expire: 60 });
    expect(mockUpdateWhere.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(revalidateTag).mock.invocationCallOrder[0]
    );
  });

  it('skips a row already canceled without calling Stripe', async () => {
    mockSelectWhere.mockResolvedValue([
      { id: 'row-1', stripeSubscriptionId: 'sub_1', status: 'canceled' },
    ]);

    await cancelAllActiveSubscriptions(testUserId);

    expect(mockCancel).not.toHaveBeenCalled();
    expect(mockUpdateSet).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('treats a Stripe 404 as success and still syncs the DB', async () => {
    mockSelectWhere.mockResolvedValue([
      { id: 'row-1', stripeSubscriptionId: 'sub_missing', status: 'active' },
    ]);
    mockCancel.mockRejectedValue({ statusCode: 404, code: 'resource_missing' });

    await expect(cancelAllActiveSubscriptions(testUserId)).resolves.toBeUndefined();

    expect(mockCaptureMessage).toHaveBeenCalled();
    expect(mockUpdateSet).toHaveBeenCalledWith(expect.objectContaining({ status: 'canceled' }));
    expect(revalidateTag).toHaveBeenCalledWith(subscriptionStatusTag(testUserId), { expire: 60 });
  });

  it('rethrows a genuine Stripe failure and does not update the DB', async () => {
    mockSelectWhere.mockResolvedValue([
      { id: 'row-1', stripeSubscriptionId: 'sub_1', status: 'active' },
    ]);
    mockCancel.mockRejectedValue({ statusCode: 500, message: 'Stripe is down' });

    await expect(cancelAllActiveSubscriptions(testUserId)).rejects.toMatchObject({
      statusCode: 500,
    });

    expect(mockUpdateSet).not.toHaveBeenCalled();
  });

  it('is a no-op for users with no subscriptions', async () => {
    mockSelectWhere.mockResolvedValue([]);

    await cancelAllActiveSubscriptions(testUserId);

    expect(mockCancel).not.toHaveBeenCalled();
    expect(mockUpdateSet).not.toHaveBeenCalled();
  });
});
