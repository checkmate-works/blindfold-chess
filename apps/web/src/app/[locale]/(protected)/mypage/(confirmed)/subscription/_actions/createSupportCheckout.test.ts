import * as Sentry from '@sentry/nextjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { hasBillingSubscriptionUncached } from '@/lib/billing/subscription';
import { BILLING_STATUSES } from '@/lib/billing/subscription-constants';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { isUserBanned } from '@/lib/moderation/ban';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getUserMock } from '@/lib/supabase/__mocks__/server';

/**
 * Tests for the support Checkout action. They mock the Stripe SDK and assert
 * what is passed to `stripe.checkout.sessions.create`.
 *
 * Among them is a regression test for the Stripe Checkout `success_url`. It
 * must point at the Checkout return route (`/api/stripe/checkout/return`)
 * and carry the literal `{CHECKOUT_SESSION_ID}` placeholder, which Stripe
 * substitutes on redirect. That route is what mirrors a subscription before
 * the user reaches `/mypage/subscription`, and what sends a one-time
 * supporter to the thank-you page; if the URL drifts, or the placeholder is
 * encoded or dropped, a freshly-paid user lands ahead of the webhook and is
 * told they have no subscription. The test pins the URL shape so any future
 * change has to update the assertion explicitly.
 */

const mockGetOrCreateStripeCustomerId = vi.fn();
const mockResolvePriceIdByLookupKey = vi.fn<(lookupKey: string) => Promise<string>>();
const mockSessionsCreate = vi.fn();

vi.mock('next/navigation');

// The real `@/lib/auth` guard runs, driven through its leaves, so the suite
// proves the action consults the ban check rather than that it calls a
// helper by name.
vi.mock('@/lib/supabase/server');
vi.mock('@/lib/moderation/ban');
vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {},
}));

vi.mock('@/lib/billing/stripe', () => ({
  getStripe: () => ({
    checkout: { sessions: { create: (...args: unknown[]) => mockSessionsCreate(...args) } },
  }),
  resolvePriceIdByLookupKey: (lookupKey: string) => mockResolvePriceIdByLookupKey(lookupKey),
}));

vi.mock('@/lib/billing/subscription');

vi.mock('@/lib/billing/stripe-customer', () => ({
  getOrCreateStripeCustomerId: (...args: unknown[]) => mockGetOrCreateStripeCustomerId(...args),
}));

vi.mock('@/lib/security/rate-limit');

vi.mock('@sentry/nextjs');

// `createSupportCheckout.ts` reads `SITE_URL` from `@/config` at the top of
// the module. We pin it so the URL assertions below are deterministic
// regardless of `process.env.NEXT_PUBLIC_SITE_URL` in the test runner.
vi.mock('@/config', async () => ({
  SITE_URL: 'https://test.example.com',
  SUPPORTED_LOCALES: (await import('@blindfold-chess/types')).SUPPORTED_LOCALES,
}));

const { createSupportCheckout } = await import('./createSupportCheckout');

const MONTHLY_5 = { kind: 'monthly', amountUsd: 5 } as const;
const ONE_TIME = { kind: 'oneTime' } as const;

describe('createSupportCheckout', () => {
  beforeEach(() => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'user-123', email: 'u@example.com' } } });
    vi.mocked(isUserBanned).mockResolvedValue(false);
    vi.mocked(checkRateLimit).mockResolvedValue({ success: true });
    vi.mocked(hasBillingSubscriptionUncached).mockResolvedValue(false);
    mockGetOrCreateStripeCustomerId.mockResolvedValue('cus_test_123');
    mockResolvePriceIdByLookupKey.mockResolvedValue('price_test_123');
    mockSessionsCreate.mockResolvedValue({ url: 'https://checkout.stripe.com/c/pay/cs_test_xyz' });
  });

  describe('Stripe success_url regression', () => {
    it.each([MONTHLY_5, ONE_TIME])(
      'points success_url at the Checkout return route with the locale and the session placeholder (%o)',
      async (choice) => {
        await expect(createSupportCheckout('en', choice)).rejects.toThrow('NEXT_REDIRECT');

        expect(mockSessionsCreate).toHaveBeenCalledTimes(1);
        const params = mockSessionsCreate.mock.calls[0][0];
        expect(params.success_url).toBe(
          'https://test.example.com/api/stripe/checkout/return?locale=en&session_id={CHECKOUT_SESSION_ID}'
        );
      }
    );

    it('carries a region-qualified locale through to the return route unchanged', async () => {
      await expect(createSupportCheckout('pt-BR', MONTHLY_5)).rejects.toThrow('NEXT_REDIRECT');

      const params = mockSessionsCreate.mock.calls[0][0];
      expect(params.success_url).toBe(
        'https://test.example.com/api/stripe/checkout/return?locale=pt-BR&session_id={CHECKOUT_SESSION_ID}'
      );
    });

    it('keeps {CHECKOUT_SESSION_ID} as a literal Stripe can substitute, not URL-encoded', async () => {
      // Stripe replaces the exact text `{CHECKOUT_SESSION_ID}`; `%7B...%7D`
      // would reach the return route verbatim and be rejected as a session id.
      await expect(createSupportCheckout('ja', MONTHLY_5)).rejects.toThrow('NEXT_REDIRECT');

      const params = mockSessionsCreate.mock.calls[0][0];
      expect(params.success_url).toContain('session_id={CHECKOUT_SESSION_ID}');
      expect(params.success_url).not.toContain('%7B');
    });
  });

  it.each([MONTHLY_5, ONE_TIME])(
    'sends a cancelled Checkout back to the support page (%o)',
    async (choice) => {
      await expect(createSupportCheckout('ja', choice)).rejects.toThrow('NEXT_REDIRECT');

      const params = mockSessionsCreate.mock.calls[0][0];
      expect(params.cancel_url).toBe('https://test.example.com/ja/support');
    }
  );

  it.each([1, 7, 50, 500])(
    'opens a subscription Checkout for $%d a month as that many of the $1 Price',
    async (amountUsd) => {
      await expect(createSupportCheckout('en', { kind: 'monthly', amountUsd })).rejects.toThrow(
        'NEXT_REDIRECT'
      );

      expect(mockResolvePriceIdByLookupKey).toHaveBeenCalledWith('support_monthly_usd');
      const params = mockSessionsCreate.mock.calls[0][0];
      expect(params.mode).toBe('subscription');
      expect(params.customer).toBe('cus_test_123');
      expect(params.line_items).toEqual([{ price: 'price_test_123', quantity: amountUsd }]);
      expect(params.subscription_data).toEqual({ metadata: { supabaseUserId: 'user-123' } });
      expect(params.payment_intent_data).toBeUndefined();
    }
  );

  it('opens a one-time payment Checkout with the pay-what-you-want Price', async () => {
    await expect(createSupportCheckout('en', ONE_TIME)).rejects.toThrow('NEXT_REDIRECT');

    expect(mockResolvePriceIdByLookupKey).toHaveBeenCalledWith('support_one_time_usd');
    const params = mockSessionsCreate.mock.calls[0][0];
    expect(params.mode).toBe('payment');
    expect(params.customer).toBe('cus_test_123');
    expect(params.line_items).toEqual([{ price: 'price_test_123', quantity: 1 }]);
    expect(params.payment_intent_data).toEqual({ metadata: { supabaseUserId: 'user-123' } });
    expect(params.subscription_data).toBeUndefined();
  });

  it.each([MONTHLY_5, ONE_TIME])(
    'leaves submit_type unset so Stripe never labels the payment a donation (%o)',
    async (choice) => {
      await expect(createSupportCheckout('en', choice)).rejects.toThrow('NEXT_REDIRECT');

      const params = mockSessionsCreate.mock.calls[0][0];
      expect(params).not.toHaveProperty('submit_type');
    }
  );

  it.each([
    ['an unknown kind', { kind: 'yearly', amountUsd: 5 }],
    ['an amount below $1', { kind: 'monthly', amountUsd: 0 }],
    ['an amount above $500', { kind: 'monthly', amountUsd: 501 }],
    ['a fractional amount', { kind: 'monthly', amountUsd: 7.5 }],
    ['an amount sent as a string', { kind: 'monthly', amountUsd: '5' }],
    ['a missing amount', { kind: 'monthly' }],
    ['the old tier field', { kind: 'monthly', tier: 5 }],
    ['null', null],
    ['a bare string', 'oneTime'],
  ])('rejects %s as invalidChoice before touching Stripe', async (_label, choice) => {
    // Server Action arguments come from the POST body, not from TypeScript.
    const result = await createSupportCheckout('en', choice as never);

    expect(result).toEqual({ error: 'invalidChoice' });
    expect(mockGetOrCreateStripeCustomerId).not.toHaveBeenCalled();
    expect(mockResolvePriceIdByLookupKey).not.toHaveBeenCalled();
    expect(mockSessionsCreate).not.toHaveBeenCalled();
  });

  it('reports a thrown Stripe error instead of swallowing it', async () => {
    // A checkout that never starts looks exactly like a user who changed
    // their mind: the action returns an error string and the page renders a
    // message. Without this report, a Stripe outage, a revoked key or a price
    // id that no longer exists all read as zero conversions rather than as an
    // incident, for as long as they last.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const stripeError = new Error('No such price: price_test_123');
    mockSessionsCreate.mockRejectedValueOnce(stripeError);

    const result = await createSupportCheckout('en', MONTHLY_5);

    expect(result).toEqual({ error: 'sessionCreationFailed' });
    expect(Sentry.captureException).toHaveBeenCalledWith(stripeError);
  });

  it('reports a lookup key with no Price behind it instead of swallowing it', async () => {
    // A lookup key missing from the Stripe dashboard breaks that choice for
    // everyone; it has to surface as an incident, not as silence.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const lookupError = new Error(
      'No active Stripe Price has the lookup key "support_one_time_usd"'
    );
    mockResolvePriceIdByLookupKey.mockRejectedValueOnce(lookupError);

    const result = await createSupportCheckout('en', ONE_TIME);

    expect(result).toEqual({ error: 'sessionCreationFailed' });
    expect(Sentry.captureException).toHaveBeenCalledWith(lookupError);
    expect(mockSessionsCreate).not.toHaveBeenCalled();
  });

  it('reports a failure to resolve the Stripe customer instead of swallowing it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const customerError = new Error('customer lookup failed');
    mockGetOrCreateStripeCustomerId.mockRejectedValueOnce(customerError);

    const result = await createSupportCheckout('en', MONTHLY_5);

    expect(result).toEqual({ error: 'sessionCreationFailed' });
    expect(Sentry.captureException).toHaveBeenCalledWith(customerError);
    expect(mockSessionsCreate).not.toHaveBeenCalled();
  });

  it('returns rateLimited error before hitting Stripe when the user has exceeded the limit', async () => {
    vi.mocked(checkRateLimit).mockResolvedValueOnce({ error: 'rateLimited' });

    const result = await createSupportCheckout('en', ONE_TIME);

    expect(result).toEqual({ error: 'rateLimited' });
    expect(mockSessionsCreate).not.toHaveBeenCalled();
  });

  it.each([MONTHLY_5, ONE_TIME])(
    'refuses a banned user before creating a Stripe customer or session (%o)',
    async (choice) => {
      // The action is reachable from the public support page and by direct
      // POST, so the `(protected)` layout's `/banned` redirect never runs for
      // it.
      vi.mocked(isUserBanned).mockResolvedValueOnce(true);

      const result = await createSupportCheckout('en', choice);

      expect(result).toEqual({ error: 'banned' });
      expect(mockGetOrCreateStripeCustomerId).not.toHaveBeenCalled();
      expect(mockSessionsCreate).not.toHaveBeenCalled();
      expect(checkRateLimit).not.toHaveBeenCalled();
    }
  );

  it('refuses a second monthly subscription for a user who already holds a billing one', async () => {
    // Stripe lets one customer subscribe twice; this check is what stands
    // between a stale tab and a double charge.
    vi.mocked(hasBillingSubscriptionUncached).mockResolvedValueOnce(true);

    const result = await createSupportCheckout('en', MONTHLY_5);

    expect(result).toEqual({ error: 'alreadySubscribed' });
    expect(hasBillingSubscriptionUncached).toHaveBeenCalledWith('user-123');
    expect(mockGetOrCreateStripeCustomerId).not.toHaveBeenCalled();
    expect(mockSessionsCreate).not.toHaveBeenCalled();
  });

  it('lets an active monthly supporter also pay once, without checking the subscription', async () => {
    vi.mocked(hasBillingSubscriptionUncached).mockResolvedValue(true);

    await expect(createSupportCheckout('en', ONE_TIME)).rejects.toThrow('NEXT_REDIRECT');

    expect(hasBillingSubscriptionUncached).not.toHaveBeenCalled();
    expect(mockSessionsCreate).toHaveBeenCalledTimes(1);
  });

  describe('a user whose subscription is past_due', () => {
    // Stripe keeps retrying a past_due charge; if a retry succeeds while a
    // second subscription exists, the user is billed twice. The subscription
    // lookup is mocked, so it answers from the real status list.
    beforeEach(() => {
      vi.mocked(hasBillingSubscriptionUncached).mockImplementation(async () =>
        (BILLING_STATUSES as readonly string[]).includes('past_due')
      );
    });

    it('is refused a monthly Checkout with alreadySubscribed', async () => {
      const result = await createSupportCheckout('en', MONTHLY_5);

      expect(result).toEqual({ error: 'alreadySubscribed' });
      expect(mockSessionsCreate).not.toHaveBeenCalled();
    });

    it('may still pay once', async () => {
      await expect(createSupportCheckout('en', ONE_TIME)).rejects.toThrow('NEXT_REDIRECT');

      expect(mockSessionsCreate).toHaveBeenCalledTimes(1);
    });
  });

  it('refuses the monthly Checkout when the existing-subscription check itself fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const lookupError = new Error('subscriptions lookup failed');
    vi.mocked(hasBillingSubscriptionUncached).mockRejectedValueOnce(lookupError);

    const result = await createSupportCheckout('en', MONTHLY_5);

    expect(result).toEqual({ error: 'sessionCreationFailed' });
    expect(Sentry.captureException).toHaveBeenCalledWith(lookupError);
    expect(mockSessionsCreate).not.toHaveBeenCalled();
  });

  it.each([MONTHLY_5, ONE_TIME])(
    'returns signInRequired for an anonymous caller instead of touching Stripe (%o)',
    async (choice) => {
      getUserMock.mockResolvedValueOnce({ data: { user: null } });

      const result = await createSupportCheckout('en', choice);

      expect(result).toEqual({ error: 'signInRequired' });
      expect(mockGetOrCreateStripeCustomerId).not.toHaveBeenCalled();
      expect(mockSessionsCreate).not.toHaveBeenCalled();
    }
  );
});
