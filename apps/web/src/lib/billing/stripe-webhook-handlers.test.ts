import { captureMessage } from '@sentry/nextjs';
import type Stripe from 'stripe';
import { describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

const mockInsertValues = vi.fn();
const mockOnConflictDoUpdate = vi.fn();
const mockUpdateSetWhere = vi.fn();
const mockUpdateReturning = vi.fn();
const mockSelectLimit = vi.fn();

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    insert: () => ({
      values: (...args: unknown[]) => {
        mockInsertValues(...args);
        return {
          onConflictDoUpdate: (...a: unknown[]) => {
            mockOnConflictDoUpdate(...a);
            return Promise.resolve();
          },
        };
      },
    }),
    update: () => ({
      set: (...args: unknown[]) => {
        mockUpdateSetWhere(...args);
        return {
          where: () => ({
            returning: () => mockUpdateReturning(),
          }),
        };
      },
    }),
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => mockSelectLimit(),
        }),
      }),
    }),
  },
}));

const mockStripe = {
  subscriptions: {
    retrieve: vi.fn(),
  },
};

vi.mock('@/lib/billing/stripe', () => ({
  getStripe: () => mockStripe,
}));

const mockRecordSupporter = vi.fn();
vi.mock('@/lib/billing/supporter-record', () => ({
  recordSupporter: (...args: unknown[]) => mockRecordSupporter(...args),
}));

const mockCaptureMessage = vi.mocked(captureMessage);
vi.mock('@sentry/nextjs');

const {
  toSubscriptionFields,
  handleCheckoutCompleted,
  handleSubscriptionUpdated,
  handleSubscriptionDeleted,
} = await import('./stripe-webhook-handlers');
const { revalidateTag } = await import('next/cache');
const { subscriptionStatusTag } = await import('@/lib/cache-tags');

// ── Helper ───────────────────────────────────────────────────────────

function createMockSubscription(
  overrides?: Partial<Stripe.Subscription> & {
    priceId?: string;
    periodStart?: number;
    periodEnd?: number;
    unitAmount?: number | null;
    quantity?: number;
  }
): Stripe.Subscription {
  const {
    priceId = 'price_abc',
    periodStart = 1700000000,
    periodEnd = 1702592000,
    unitAmount = 100,
    quantity = 7,
    ...rest
  } = overrides ?? {};

  return {
    id: 'sub_123',
    status: 'active',
    cancel_at: null,
    items: {
      data: [
        {
          price: { id: priceId, unit_amount: unitAmount, currency: 'usd' },
          quantity,
          current_period_start: periodStart,
          current_period_end: periodEnd,
        },
      ],
    },
    ...rest,
  } as unknown as Stripe.Subscription;
}

// ── toSubscriptionFields ─────────────────────────────────────────────

describe('toSubscriptionFields', () => {
  it('should map an active Stripe Subscription to DB fields', () => {
    const subscription = createMockSubscription();
    const fields = toSubscriptionFields(subscription);

    expect(fields).toEqual({
      stripePriceId: 'price_abc',
      amountMinor: 700,
      currency: 'usd',
      status: 'active',
      cancelAt: null,
      currentPeriodStart: new Date(1700000000 * 1000),
      currentPeriodEnd: new Date(1702592000 * 1000),
    });
  });

  it('records the monthly amount as the unit amount times the quantity', () => {
    const fields = toSubscriptionFields(createMockSubscription({ unitAmount: 100, quantity: 42 }));
    expect(fields.amountMinor).toBe(4200);
    expect(fields.currency).toBe('usd');
  });

  it('leaves the amount unknown for a Price without a fixed unit amount', () => {
    const fields = toSubscriptionFields(createMockSubscription({ unitAmount: null }));
    expect(fields.amountMinor).toBeNull();
    expect(fields.currency).toBeNull();
  });

  it('should handle trialing status', () => {
    const fields = toSubscriptionFields(createMockSubscription({ status: 'trialing' }));
    expect(fields.status).toBe('trialing');
  });

  it('should handle canceled status', () => {
    const fields = toSubscriptionFields(createMockSubscription({ status: 'canceled' }));
    expect(fields.status).toBe('canceled');
  });

  it('should handle past_due status', () => {
    const fields = toSubscriptionFields(createMockSubscription({ status: 'past_due' }));
    expect(fields.status).toBe('past_due');
  });

  it('should handle unpaid status', () => {
    const fields = toSubscriptionFields(createMockSubscription({ status: 'unpaid' }));
    expect(fields.status).toBe('unpaid');
  });

  it('should handle incomplete status', () => {
    const fields = toSubscriptionFields(createMockSubscription({ status: 'incomplete' }));
    expect(fields.status).toBe('incomplete');
  });

  it('should handle incomplete_expired status', () => {
    const fields = toSubscriptionFields(createMockSubscription({ status: 'incomplete_expired' }));
    expect(fields.status).toBe('incomplete_expired');
  });

  it('should handle paused status', () => {
    const fields = toSubscriptionFields(createMockSubscription({ status: 'paused' }));
    expect(fields.status).toBe('paused');
  });

  it('should map cancel_at to a Date when set', () => {
    const fields = toSubscriptionFields(
      createMockSubscription({ cancel_at: 1778917194 } as Record<string, unknown>)
    );
    expect(fields.cancelAt).toEqual(new Date(1778917194 * 1000));
  });

  it('should clear cancelAt once the subscription is canceled, even if Stripe still carries cancel_at', () => {
    const fields = toSubscriptionFields(
      createMockSubscription({ status: 'canceled', cancel_at: 1702592000 } as Record<
        string,
        unknown
      >)
    );
    expect(fields).toMatchObject({ status: 'canceled', cancelAt: null });
  });

  it('should map cancel_at to null when not set', () => {
    const fields = toSubscriptionFields(
      createMockSubscription({ cancel_at: null } as Record<string, unknown>)
    );
    expect(fields.cancelAt).toBeNull();
  });

  it('should map cancel_at=0 to null (falsy value treated as unset)', () => {
    // cancel_at=0 is epoch zero. The current implementation uses a truthy check
    // (`subscription.cancel_at ? ...`), so 0 is treated as null/unset.
    // This documents the current behavior — Stripe never sends cancel_at=0
    // in practice, but if it did, this would silently discard the value.
    const fields = toSubscriptionFields(
      createMockSubscription({ cancel_at: 0 } as Record<string, unknown>)
    );
    expect(fields.cancelAt).toBeNull();
  });

  it('should convert Unix timestamps to Date objects', () => {
    const fields = toSubscriptionFields(createMockSubscription());

    expect(fields.currentPeriodStart).toBeInstanceOf(Date);
    expect(fields.currentPeriodEnd).toBeInstanceOf(Date);
    expect(fields.currentPeriodStart.getTime()).toBe(1700000000000);
    expect(fields.currentPeriodEnd.getTime()).toBe(1702592000000);
  });

  it('should handle epoch 0 timestamps', () => {
    const fields = toSubscriptionFields(createMockSubscription({ periodStart: 0, periodEnd: 0 }));

    expect(fields.currentPeriodStart).toEqual(new Date(0));
    expect(fields.currentPeriodEnd).toEqual(new Date(0));
  });

  it('should handle very large timestamps (year 2038+ boundary)', () => {
    const fields = toSubscriptionFields(
      createMockSubscription({ periodStart: 2147483647, periodEnd: 2147483648 })
    );

    expect(fields.currentPeriodStart).toEqual(new Date(2147483647 * 1000));
    expect(fields.currentPeriodEnd).toEqual(new Date(2147483648 * 1000));
  });

  it('should use the first subscription item when multiple items exist', () => {
    const sub = {
      id: 'sub_multi',
      status: 'active',
      cancel_at: null,
      items: {
        data: [
          {
            price: { id: 'price_first' },
            current_period_start: 1700000000,
            current_period_end: 1702592000,
          },
          {
            price: { id: 'price_second' },
            current_period_start: 1700000000,
            current_period_end: 1702592000,
          },
        ],
      },
    } as unknown as Stripe.Subscription;

    const fields = toSubscriptionFields(sub);
    expect(fields.stripePriceId).toBe('price_first');
  });

  it('should correctly map different price IDs', () => {
    const fields = toSubscriptionFields(
      createMockSubscription({ priceId: 'price_annual_xyz_999' })
    );
    expect(fields.stripePriceId).toBe('price_annual_xyz_999');
  });

  it('should throw when items.data is empty', () => {
    const sub = {
      id: 'sub_empty',
      status: 'active',
      cancel_at: null,
      items: { data: [] },
    } as unknown as Stripe.Subscription;

    expect(() => toSubscriptionFields(sub)).toThrow('Subscription sub_empty has no items');
  });
});

// ── handleCheckoutCompleted ──────────────────────────────────────────

describe('handleCheckoutCompleted', () => {
  it('records a paid one-time support payment as support, without mirroring anything', async () => {
    // The payment itself stays in Stripe, the ledger; the app keeps only the
    // fact that the member has supported, which lets them pick a badge.
    const session = {
      mode: 'payment',
      payment_status: 'paid',
      subscription: null,
      customer: 'cus_456',
    } as unknown as Stripe.Checkout.Session;
    mockSelectLimit.mockResolvedValue([{ userId: 'user_789' }]);

    await expect(handleCheckoutCompleted(session)).resolves.toBeUndefined();

    expect(vi.mocked(mockStripe.subscriptions.retrieve)).not.toHaveBeenCalled();
    expect(mockInsertValues).not.toHaveBeenCalled();
    expect(mockRecordSupporter).toHaveBeenCalledWith('user_789');
  });

  it('does not record a one-time payment that is not paid yet', async () => {
    const session = {
      mode: 'payment',
      payment_status: 'unpaid',
      customer: 'cus_456',
    } as unknown as Stripe.Checkout.Session;

    await expect(handleCheckoutCompleted(session)).resolves.toBeUndefined();

    expect(mockRecordSupporter).not.toHaveBeenCalled();
  });

  it('reports a paid one-time payment from an unknown customer and records nothing', async () => {
    const session = {
      id: 'cs_unknown',
      mode: 'payment',
      payment_status: 'paid',
      customer: 'cus_unknown',
    } as unknown as Stripe.Checkout.Session;
    mockSelectLimit.mockResolvedValue([]);

    await expect(handleCheckoutCompleted(session)).resolves.toBeUndefined();

    expect(mockCaptureMessage).toHaveBeenCalledWith(
      expect.stringContaining('(session: cs_unknown, one-time payment)'),
      'error'
    );
    expect(mockRecordSupporter).not.toHaveBeenCalled();
  });

  it('should skip if session mode is setup', async () => {
    const session = {
      mode: 'setup',
      subscription: 'sub_123',
    } as unknown as Stripe.Checkout.Session;

    await handleCheckoutCompleted(session);

    expect(vi.mocked(mockStripe.subscriptions.retrieve)).not.toHaveBeenCalled();
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('should skip if session.subscription is null', async () => {
    const session = {
      mode: 'subscription',
      subscription: null,
    } as unknown as Stripe.Checkout.Session;

    await handleCheckoutCompleted(session);

    expect(vi.mocked(mockStripe.subscriptions.retrieve)).not.toHaveBeenCalled();
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('should skip if session.subscription is undefined', async () => {
    const session = {
      mode: 'subscription',
      subscription: undefined,
    } as unknown as Stripe.Checkout.Session;

    await handleCheckoutCompleted(session);

    expect(vi.mocked(mockStripe.subscriptions.retrieve)).not.toHaveBeenCalled();
  });

  it('should skip if session.subscription is empty string (falsy)', async () => {
    const session = {
      mode: 'subscription',
      subscription: '',
    } as unknown as Stripe.Checkout.Session;

    await handleCheckoutCompleted(session);

    expect(vi.mocked(mockStripe.subscriptions.retrieve)).not.toHaveBeenCalled();
  });

  it('should report to Sentry and return when session.customer is null', async () => {
    const session = {
      id: 'cs_test_123',
      mode: 'subscription',
      subscription: 'sub_123',
      customer: null,
    } as unknown as Stripe.Checkout.Session;

    vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
      createMockSubscription() as unknown as Stripe.Response<Stripe.Subscription>
    );

    await handleCheckoutCompleted(session);

    expect(mockCaptureMessage).toHaveBeenCalledWith(
      'checkout.session.completed: session cs_test_123 has no customer (subscription: sub_123)',
      'error'
    );
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('should report to Sentry with error severity (not warning) when session.customer is null', async () => {
    const session = {
      id: 'cs_sev_test',
      mode: 'subscription',
      subscription: 'sub_sev',
      customer: null,
    } as unknown as Stripe.Checkout.Session;

    vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
      createMockSubscription() as unknown as Stripe.Response<Stripe.Subscription>
    );

    await handleCheckoutCompleted(session);

    expect(mockCaptureMessage).toHaveBeenCalledWith(expect.any(String), 'error');
  });

  it('should not call revalidateTag when session.customer is null', async () => {
    const session = {
      id: 'cs_no_reval',
      mode: 'subscription',
      subscription: 'sub_no_reval',
      customer: null,
    } as unknown as Stripe.Checkout.Session;

    vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
      createMockSubscription() as unknown as Stripe.Response<Stripe.Subscription>
    );

    await handleCheckoutCompleted(session);

    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('should handle session.customer as Stripe.Customer object', async () => {
    const session = {
      mode: 'subscription',
      subscription: 'sub_cust_obj',
      customer: { id: 'cus_from_object' },
    } as unknown as Stripe.Checkout.Session;

    vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
      createMockSubscription() as unknown as Stripe.Response<Stripe.Subscription>
    );
    mockSelectLimit.mockResolvedValue([{ userId: 'user_from_obj' }]);

    await handleCheckoutCompleted(session);

    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_from_obj',
      })
    );
  });

  it('should handle session.subscription as Stripe.Subscription object', async () => {
    const session = {
      mode: 'subscription',
      subscription: { id: 'sub_from_object' },
      customer: 'cus_sub_obj',
    } as unknown as Stripe.Checkout.Session;

    vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
      createMockSubscription({ id: 'sub_from_object' } as Record<
        string,
        unknown
      >) as unknown as Stripe.Response<Stripe.Subscription>
    );
    mockSelectLimit.mockResolvedValue([{ userId: 'user_sub_obj' }]);

    await handleCheckoutCompleted(session);

    expect(vi.mocked(mockStripe.subscriptions.retrieve)).toHaveBeenCalledWith('sub_from_object');
  });

  it('should report to Sentry and acknowledge when no customer record is found', async () => {
    mockCaptureMessage.mockClear();
    vi.mocked(revalidateTag).mockClear();
    const session = {
      id: 'cs_unknown',
      mode: 'subscription',
      subscription: 'sub_123',
      customer: 'cus_unknown',
    } as unknown as Stripe.Checkout.Session;

    vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
      createMockSubscription() as unknown as Stripe.Response<Stripe.Subscription>
    );
    mockSelectLimit.mockResolvedValue([]);

    // Resolving (not rejecting) is the point: the route turns a rejection
    // into a 500 and Stripe redelivers a 500 for three days, but no retry
    // can produce a `stripe_customers` row for a customer this app never
    // created.
    await expect(handleCheckoutCompleted(session)).resolves.toBeUndefined();

    expect(mockCaptureMessage).toHaveBeenCalledWith(
      expect.stringContaining('no stripe_customers record for customer cus_unknown'),
      'error'
    );
    expect(mockInsertValues).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('should upsert subscription when checkout completes successfully', async () => {
    const session = {
      mode: 'subscription',
      subscription: 'sub_123',
      customer: 'cus_456',
    } as unknown as Stripe.Checkout.Session;

    vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
      createMockSubscription() as unknown as Stripe.Response<Stripe.Subscription>
    );
    mockSelectLimit.mockResolvedValue([{ userId: 'user_789' }]);

    await handleCheckoutCompleted(session);

    expect(vi.mocked(mockStripe.subscriptions.retrieve)).toHaveBeenCalledWith('sub_123');
    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_789',
        stripeSubscriptionId: 'sub_123',
        stripePriceId: 'price_abc',
        status: 'active',
      })
    );
    expect(mockOnConflictDoUpdate).toHaveBeenCalled();
    expect(revalidateTag).toHaveBeenCalledWith(subscriptionStatusTag('user_789'), { expire: 60 });
    expect(mockRecordSupporter).toHaveBeenCalledWith('user_789');
  });

  it('should pass subscription ID as string to stripe.subscriptions.retrieve', async () => {
    const session = {
      mode: 'subscription',
      subscription: 'sub_specific_id',
      customer: 'cus_456',
    } as unknown as Stripe.Checkout.Session;

    vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
      createMockSubscription() as unknown as Stripe.Response<Stripe.Subscription>
    );
    mockSelectLimit.mockResolvedValue([{ userId: 'user_789' }]);

    await handleCheckoutCompleted(session);

    expect(vi.mocked(mockStripe.subscriptions.retrieve)).toHaveBeenCalledWith('sub_specific_id');
  });

  it('should include all mapped subscription fields in the upsert', async () => {
    const sub = createMockSubscription({
      status: 'trialing',
      cancel_at: null,
      priceId: 'price_trial',
      periodStart: 1710000000,
      periodEnd: 1712678400,
    } as Record<string, unknown>);

    const session = {
      mode: 'subscription',
      subscription: sub.id,
      customer: 'cus_456',
    } as unknown as Stripe.Checkout.Session;

    vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
      sub as unknown as Stripe.Response<Stripe.Subscription>
    );
    mockSelectLimit.mockResolvedValue([{ userId: 'user_trial' }]);

    await handleCheckoutCompleted(session);

    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_trial',
        stripeSubscriptionId: 'sub_123',
        stripePriceId: 'price_trial',
        status: 'trialing',
        cancelAt: null,
        currentPeriodStart: new Date(1710000000 * 1000),
        currentPeriodEnd: new Date(1712678400 * 1000),
      })
    );
  });
});

// ── handleSubscriptionUpdated ────────────────────────────────────────

/**
 * Deliver a `customer.subscription.updated` payload while Stripe reports
 * `current` (default: the payload itself) when the handler fetches the
 * subscription back.
 */
async function deliverUpdated(
  payload: Stripe.Subscription,
  current: Stripe.Subscription = payload
): Promise<void> {
  vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
    current as unknown as Stripe.Response<Stripe.Subscription>
  );
  await handleSubscriptionUpdated(payload);
}

describe('handleSubscriptionUpdated', () => {
  it('should update subscription fields in DB', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'some-id', userId: 'user_1' }]);

    await deliverUpdated(createMockSubscription());

    expect(mockUpdateSetWhere).toHaveBeenCalledWith(
      expect.objectContaining({
        stripePriceId: 'price_abc',
        status: 'active',
        cancelAt: null,
        updatedAt: expect.any(Date),
      })
    );
  });

  it('should call revalidateTag after update', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'some-id', userId: 'user_1' }]);

    await deliverUpdated(createMockSubscription());

    expect(revalidateTag).toHaveBeenCalledWith(subscriptionStatusTag('user_1'), { expire: 60 });
  });

  it('should pass updated fields for a past_due subscription', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'some-id', userId: 'user_1' }]);

    await deliverUpdated(
      createMockSubscription({ status: 'past_due', cancel_at: 1778917194 } as Record<
        string,
        unknown
      >)
    );

    expect(mockUpdateSetWhere).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'past_due',
        cancelAt: new Date(1778917194 * 1000),
      })
    );
  });

  it('should include updatedAt as a Date in the set call', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'some-id', userId: 'user_1' }]);

    const before = Date.now();
    await deliverUpdated(createMockSubscription());
    const after = Date.now();

    const setArgs = mockUpdateSetWhere.mock.calls[0][0];
    expect(setArgs.updatedAt).toBeInstanceOf(Date);
    expect(setArgs.updatedAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(setArgs.updatedAt.getTime()).toBeLessThanOrEqual(after);
  });

  it('should update with trialing status and new period timestamps', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'some-id', userId: 'user_1' }]);

    const sub = createMockSubscription({
      status: 'trialing',
      periodStart: 1710000000,
      periodEnd: 1712678400,
    });

    await deliverUpdated(sub);

    expect(mockUpdateSetWhere).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'trialing',
        currentPeriodStart: new Date(1710000000 * 1000),
        currentPeriodEnd: new Date(1712678400 * 1000),
      })
    );
  });

  it('should insert subscription when update affects 0 rows and customer record exists', async () => {
    mockUpdateReturning.mockResolvedValue([]);
    mockSelectLimit.mockResolvedValue([{ userId: 'user_recovered' }]);

    const sub = createMockSubscription({ customer: 'cus_recovery' } as Record<string, unknown>);
    await deliverUpdated(sub);

    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_recovered',
        stripeSubscriptionId: 'sub_123',
        stripePriceId: 'price_abc',
        status: 'active',
      })
    );
    expect(mockOnConflictDoUpdate).toHaveBeenCalled();
    expect(revalidateTag).toHaveBeenCalledWith(subscriptionStatusTag('user_recovered'), {
      expire: 60,
    });
  });

  it('should report to Sentry when update affects 0 rows and no customer record found', async () => {
    mockUpdateReturning.mockResolvedValue([]);
    mockSelectLimit.mockResolvedValue([]);

    const sub = createMockSubscription({ customer: 'cus_orphan' } as Record<string, unknown>);
    await deliverUpdated(sub);

    expect(mockCaptureMessage).toHaveBeenCalledWith(
      expect.stringContaining('no stripe_customers record for customer cus_orphan'),
      'warning'
    );
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('should not attempt recovery when update affects rows', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'existing-id', userId: 'user_1' }]);

    await deliverUpdated(
      createMockSubscription({ customer: 'cus_existing' } as Record<string, unknown>)
    );

    expect(mockSelectLimit).not.toHaveBeenCalled();
    expect(mockInsertValues).not.toHaveBeenCalled();
    expect(mockCaptureMessage).not.toHaveBeenCalled();
  });

  it('should handle subscription.customer as Stripe.Customer object during recovery', async () => {
    mockUpdateReturning.mockResolvedValue([]);
    mockSelectLimit.mockResolvedValue([{ userId: 'user_obj' }]);

    const sub = createMockSubscription({
      customer: { id: 'cus_from_obj' },
    } as Record<string, unknown>);
    await deliverUpdated(sub);

    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_obj',
        stripeSubscriptionId: 'sub_123',
      })
    );
  });

  it('should handle subscription.customer as Stripe.Customer object when no customer record found (Sentry path)', async () => {
    mockUpdateReturning.mockResolvedValue([]);
    mockSelectLimit.mockResolvedValue([]);

    const sub = createMockSubscription({
      customer: { id: 'cus_obj_orphan' },
    } as Record<string, unknown>);
    await deliverUpdated(sub);

    expect(mockCaptureMessage).toHaveBeenCalledWith(
      expect.stringContaining('no stripe_customers record for customer cus_obj_orphan'),
      'warning'
    );
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('should propagate DB errors from recovery insert', async () => {
    mockUpdateReturning.mockResolvedValue([]);
    mockSelectLimit.mockResolvedValue([{ userId: 'user_err' }]);
    mockInsertValues.mockImplementationOnce(() => {
      throw new Error('DB connection lost');
    });

    const sub = createMockSubscription({ customer: 'cus_db_err' } as Record<string, unknown>);

    await expect(deliverUpdated(sub)).rejects.toThrow('DB connection lost');
  });

  it('should call revalidateTag even when recovery insert is performed', async () => {
    mockUpdateReturning.mockResolvedValue([]);
    mockSelectLimit.mockResolvedValue([{ userId: 'user_revalidate' }]);

    const sub = createMockSubscription({ customer: 'cus_reval' } as Record<string, unknown>);
    await deliverUpdated(sub);

    expect(revalidateTag).toHaveBeenCalledWith(subscriptionStatusTag('user_revalidate'), {
      expire: 60,
    });
  });

  it('does not revalidate any tag when no user could be resolved for the subscription', async () => {
    mockUpdateReturning.mockResolvedValue([]);
    mockSelectLimit.mockResolvedValue([]);

    const sub = createMockSubscription({ customer: 'cus_no_record' } as Record<string, unknown>);
    await deliverUpdated(sub);

    expect(mockCaptureMessage).toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('should include correct subscription fields in recovery insert', async () => {
    mockUpdateReturning.mockResolvedValue([]);
    mockSelectLimit.mockResolvedValue([{ userId: 'user_fields' }]);

    const sub = createMockSubscription({
      customer: 'cus_fields',
      status: 'past_due',
      cancel_at: 1778917194,
      priceId: 'price_recovery',
      periodStart: 1710000000,
      periodEnd: 1712678400,
    } as Record<string, unknown>);
    await deliverUpdated(sub);

    expect(mockInsertValues).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user_fields',
        stripeSubscriptionId: 'sub_123',
        stripePriceId: 'price_recovery',
        status: 'past_due',
        cancelAt: new Date(1778917194 * 1000),
        currentPeriodStart: new Date(1710000000 * 1000),
        currentPeriodEnd: new Date(1712678400 * 1000),
      })
    );
  });

  it('should propagate DB errors from the initial update query', async () => {
    mockUpdateReturning.mockRejectedValue(new Error('Update query failed'));

    await expect(deliverUpdated(createMockSubscription())).rejects.toThrow('Update query failed');
  });
  it('fetches the subscription from Stripe by the payload id instead of trusting the payload', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'some-id', userId: 'user_1' }]);
    vi.mocked(mockStripe.subscriptions.retrieve).mockClear();

    await deliverUpdated(createMockSubscription({ id: 'sub_fetch_me' }));

    expect(mockStripe.subscriptions.retrieve).toHaveBeenCalledWith('sub_fetch_me');
  });

  it('does not revive a canceled subscription when a stale active payload arrives late', async () => {
    // `deleted` was processed first; this `updated` event was created earlier
    // but delivered afterwards, still carrying `status: active`.
    mockUpdateReturning.mockResolvedValue([{ id: 'some-id', userId: 'user_1' }]);
    mockUpdateSetWhere.mockClear();
    const stalePayload = createMockSubscription({ status: 'active' });
    const current = createMockSubscription({ status: 'canceled', cancel_at: 1702592000 } as Record<
      string,
      unknown
    >);

    await deliverUpdated(stalePayload, current);

    expect(mockUpdateSetWhere).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'canceled', cancelAt: null })
    );
    expect(mockUpdateSetWhere).not.toHaveBeenCalledWith(
      expect.objectContaining({ status: 'active' })
    );
  });

  it('propagates a Stripe fetch failure so the route answers 500 and Stripe retries', async () => {
    vi.mocked(mockStripe.subscriptions.retrieve).mockRejectedValue(new Error('stripe down'));
    mockUpdateSetWhere.mockClear();

    await expect(handleSubscriptionUpdated(createMockSubscription())).rejects.toThrow(
      'stripe down'
    );
    expect(mockUpdateSetWhere).not.toHaveBeenCalled();
  });
});

// ── handleSubscriptionDeleted ────────────────────────────────────────

describe('handleSubscriptionDeleted', () => {
  it('should set status to canceled and cancelAt to null', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'some-id', userId: 'user_1' }]);

    await handleSubscriptionDeleted(createMockSubscription());

    expect(mockUpdateSetWhere).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'canceled',
        cancelAt: null,
        updatedAt: expect.any(Date),
      })
    );
  });

  it('should call revalidateTag after deletion', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'some-id', userId: 'user_1' }]);

    await handleSubscriptionDeleted(createMockSubscription());

    expect(revalidateTag).toHaveBeenCalledWith(subscriptionStatusTag('user_1'), { expire: 60 });
  });

  it('should override whatever previous status the subscription had', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'some-id', userId: 'user_1' }]);

    await handleSubscriptionDeleted(createMockSubscription({ status: 'active' }));

    expect(mockUpdateSetWhere).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'canceled' })
    );
  });

  it('writes exactly the columns and values cancelAllActiveSubscriptions writes', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'some-id', userId: 'user_1' }]);

    await handleSubscriptionDeleted(createMockSubscription());

    // Account deletion cancels through Stripe and then syncs the row itself, so
    // this handler and `cancelAllActiveSubscriptions` both write the row for the
    // same cancellation, in an order nobody controls. They are only idempotent
    // while this exact shape matches the one asserted in
    // cancel-subscriptions.test.ts.
    expect(mockUpdateSetWhere).toHaveBeenCalledWith({
      status: 'canceled',
      cancelAt: null,
      updatedAt: expect.any(Date),
    });
  });

  it('should force cancelAt to null regardless of input', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'some-id', userId: 'user_1' }]);

    await handleSubscriptionDeleted(
      createMockSubscription({ cancel_at: 1778917194 } as Record<string, unknown>)
    );

    expect(mockUpdateSetWhere).toHaveBeenCalledWith(expect.objectContaining({ cancelAt: null }));
  });

  it('should include updatedAt as a Date in the set call', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'some-id', userId: 'user_1' }]);

    const before = Date.now();
    await handleSubscriptionDeleted(createMockSubscription());
    const after = Date.now();

    const setArgs = mockUpdateSetWhere.mock.calls[0][0];
    expect(setArgs.updatedAt).toBeInstanceOf(Date);
    expect(setArgs.updatedAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(setArgs.updatedAt.getTime()).toBeLessThanOrEqual(after);
  });

  it('should not include subscription field mapping (uses hardcoded values)', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'some-id', userId: 'user_1' }]);

    await handleSubscriptionDeleted(createMockSubscription({ priceId: 'price_should_be_ignored' }));

    const setArgs = mockUpdateSetWhere.mock.calls[0][0];
    // handleSubscriptionDeleted does NOT use toSubscriptionFields — it sets hardcoded values
    expect(setArgs).not.toHaveProperty('stripePriceId');
    expect(setArgs).not.toHaveProperty('currentPeriodStart');
    expect(setArgs).not.toHaveProperty('currentPeriodEnd');
  });

  it('should report to Sentry when update affects 0 rows', async () => {
    mockUpdateReturning.mockResolvedValue([]);

    await handleSubscriptionDeleted(createMockSubscription());

    expect(mockCaptureMessage).toHaveBeenCalledWith(
      expect.stringContaining('no subscription record found for subscription sub_123'),
      'warning'
    );
  });

  it('should not report to Sentry when update affects rows', async () => {
    mockUpdateReturning.mockResolvedValue([{ id: 'existing-id', userId: 'user_1' }]);

    await handleSubscriptionDeleted(createMockSubscription());

    expect(mockCaptureMessage).not.toHaveBeenCalled();
  });

  it('does not revalidate any tag when no row was updated', async () => {
    mockUpdateReturning.mockResolvedValue([]);

    await handleSubscriptionDeleted(createMockSubscription());

    expect(mockCaptureMessage).toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('should include subscription ID in Sentry message when 0 rows affected', async () => {
    mockUpdateReturning.mockResolvedValue([]);

    const sub = createMockSubscription({ id: 'sub_specific_deleted' } as Record<string, unknown>);
    await handleSubscriptionDeleted(sub);

    expect(mockCaptureMessage).toHaveBeenCalledWith(
      expect.stringContaining('sub_specific_deleted'),
      'warning'
    );
  });

  it('should propagate DB errors from the update query', async () => {
    mockUpdateReturning.mockRejectedValue(new Error('Delete update failed'));

    await expect(handleSubscriptionDeleted(createMockSubscription())).rejects.toThrow(
      'Delete update failed'
    );
  });
});
