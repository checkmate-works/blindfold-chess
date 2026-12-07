import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

import {
  BENEFIT_ACTIVE_STATUSES,
  BILLING_STATUSES,
  DISPLAYABLE_STATUSES,
  isCancellationScheduled,
  isSubscriptionActive,
} from './subscription-constants';

const mockSelectLimit = vi.fn();
const mockWhere = vi.fn();

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: () => ({
      from: () => ({
        where: (condition: SQL) => {
          mockWhere(condition);
          return { limit: () => mockSelectLimit() };
        },
      }),
    }),
  },
}));

const { hasActiveSubscription, hasBillingSubscriptionUncached } = await import('./subscription');

describe('hasBillingSubscriptionUncached', () => {
  it('is true when a billing row exists', async () => {
    mockSelectLimit.mockResolvedValue([{ id: 'sub-row' }]);
    await expect(hasBillingSubscriptionUncached('user-1')).resolves.toBe(true);
  });

  it('counts a past_due subscription, so a second monthly Checkout cannot bill twice while Stripe retries', async () => {
    mockWhere.mockClear();
    mockSelectLimit.mockResolvedValue([]);

    await hasBillingSubscriptionUncached('user-1');

    const { params } = new PgDialect().sqlToQuery(mockWhere.mock.calls[0][0] as SQL);
    expect(params).toEqual(expect.arrayContaining([...BILLING_STATUSES]));
    expect(params).toContain('past_due');
    expect(params).not.toContain('unpaid');
    expect(params).not.toContain('incomplete');
  });

  it('is false when no row matches', async () => {
    mockSelectLimit.mockResolvedValue([]);
    await expect(hasBillingSubscriptionUncached('user-1')).resolves.toBe(false);
  });

  it('throws on a query failure where the cached check would answer false', async () => {
    // The cached check only decides what a page shows and fails soft; this
    // one gates a payment and must not let an outage read as "no
    // subscription, go ahead".
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockSelectLimit.mockRejectedValue(new Error('connection lost'));

    await expect(hasBillingSubscriptionUncached('user-1')).rejects.toThrow('connection lost');
    await expect(hasActiveSubscription('user-1')).resolves.toBe(false);
  });
});

describe('BENEFIT_ACTIVE_STATUSES', () => {
  it('should contain active and trialing', () => {
    expect(BENEFIT_ACTIVE_STATUSES).toContain('active');
    expect(BENEFIT_ACTIVE_STATUSES).toContain('trialing');
  });

  it('should have exactly 2 statuses', () => {
    expect(BENEFIT_ACTIVE_STATUSES).toHaveLength(2);
  });

  it('should not contain past_due', () => {
    expect(BENEFIT_ACTIVE_STATUSES).not.toContain('past_due');
  });

  it('should not contain canceled', () => {
    expect(BENEFIT_ACTIVE_STATUSES).not.toContain('canceled');
  });
});

describe('BILLING_STATUSES', () => {
  it('should refuse a second monthly Checkout while Stripe retries a past_due charge, which would bill twice', () => {
    expect(BILLING_STATUSES).toContain('past_due');
  });

  it('should include every status shown as a current supporter', () => {
    for (const status of BENEFIT_ACTIVE_STATUSES) {
      expect(BILLING_STATUSES).toContain(status);
    }
  });

  it('should not include unpaid or incomplete, whose rows /mypage does not show to the refused user', () => {
    expect(BILLING_STATUSES).not.toContain('unpaid');
    expect(BILLING_STATUSES).not.toContain('incomplete');
    expect(BILLING_STATUSES).not.toContain('incomplete_expired');
  });

  it('should only name statuses /mypage displays, so a refused user finds their subscription there', () => {
    for (const status of BILLING_STATUSES) {
      expect(DISPLAYABLE_STATUSES as readonly string[]).toContain(status);
    }
  });
});

describe('DISPLAYABLE_STATUSES', () => {
  it('should contain active, trialing, and past_due', () => {
    expect(DISPLAYABLE_STATUSES).toContain('active');
    expect(DISPLAYABLE_STATUSES).toContain('trialing');
    expect(DISPLAYABLE_STATUSES).toContain('past_due');
  });

  it('should have exactly 3 statuses', () => {
    expect(DISPLAYABLE_STATUSES).toHaveLength(3);
  });

  it('should not contain canceled', () => {
    expect(DISPLAYABLE_STATUSES).not.toContain('canceled');
  });

  it('should not contain unpaid', () => {
    expect(DISPLAYABLE_STATUSES).not.toContain('unpaid');
  });

  it('should be a superset of BENEFIT_ACTIVE_STATUSES', () => {
    for (const status of BENEFIT_ACTIVE_STATUSES) {
      expect(DISPLAYABLE_STATUSES).toContain(status);
    }
  });
});

describe('isSubscriptionActive', () => {
  it('should accept every status in the active list', () => {
    for (const status of BENEFIT_ACTIVE_STATUSES) {
      expect(isSubscriptionActive({ status })).toBe(true);
    }
  });

  it('should reject past_due even though it is still displayable', () => {
    expect(isSubscriptionActive({ status: 'past_due' })).toBe(false);
  });

  it('should reject a terminated subscription', () => {
    expect(isSubscriptionActive({ status: 'canceled' })).toBe(false);
  });

  it('should reject a status Stripe may add that we have not opted into', () => {
    expect(isSubscriptionActive({ status: 'paused' })).toBe(false);
  });

  it('should agree with the status list the SQL readers filter on', () => {
    // `hasActiveSubscription` and the admin users query cannot call this
    // predicate — it does not compile to SQL — so they filter on
    // BENEFIT_ACTIVE_STATUSES instead. The two forms must accept the same set.
    for (const status of DISPLAYABLE_STATUSES) {
      expect(isSubscriptionActive({ status })).toBe(
        (BENEFIT_ACTIVE_STATUSES as readonly string[]).includes(status)
      );
    }
  });

  it('should ignore the billing period, so webhook lag cannot make a paying supporter read as lapsed', () => {
    const lapsed = { status: 'active', currentPeriodEnd: new Date('2020-01-01T00:00:00Z') };

    expect(isSubscriptionActive(lapsed)).toBe(true);
  });
});

describe('isCancellationScheduled', () => {
  it('should be true while a cancellation is pending', () => {
    expect(isCancellationScheduled({ cancelAt: new Date('2030-01-01T00:00:00Z') })).toBe(true);
  });

  it('should be false for a subscription that renews normally', () => {
    expect(isCancellationScheduled({ cancelAt: null })).toBe(false);
  });

  it('should stay independent of whether the subscription is active', () => {
    // A subscription cancelled mid-period stays active until the period
    // ends: both predicates are true at once, and the card shows
    // "canceling" over a plan that is still working.
    const canceling = { status: 'active', cancelAt: new Date('2030-01-01T00:00:00Z') };

    expect(isSubscriptionActive(canceling)).toBe(true);
    expect(isCancellationScheduled(canceling)).toBe(true);
  });
});
