import { captureMessage } from '@sentry/nextjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authenticateAndGuardApi as mockGuard } from '@/lib/__mocks__/auth';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';

const mockSessionsRetrieve = vi.fn();
const mockGetStripeCustomerId = vi.fn();
const mockUpsert = vi.fn();
const mockCaptureMessage = vi.mocked(captureMessage);

vi.mock('@/lib/auth');

vi.mock('@/lib/billing/stripe', () => ({
  getStripe: () => ({
    checkout: { sessions: { retrieve: (...args: unknown[]) => mockSessionsRetrieve(...args) } },
  }),
}));

vi.mock('@/lib/billing/stripe-customer', () => ({
  getStripeCustomerId: (...args: unknown[]) => mockGetStripeCustomerId(...args),
}));

vi.mock('@/lib/billing/stripe-webhook-handlers', () => ({
  upsertSubscriptionMirror: (...args: unknown[]) => mockUpsert(...args),
}));

// The route reads `RATE_LIMITS.checkoutReturn`; the shared mock re-exports
// the real table so the assertion below is against the config that ships.
// Its actual import reaches `@/lib/db`, which builds a client at import time,
// hence the schema-only double.
vi.mock('@/lib/security/rate-limit');
vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {},
}));

vi.mock('@/lib/sentry/capture-error');

vi.mock('@sentry/nextjs');

vi.mock('@/config', async () => ({
  DEFAULT_LOCALE: 'en',
  IS_LOCAL_DEV: true,
  SUPPORTED_LOCALES: (await import('@blindfold-chess/types')).SUPPORTED_LOCALES,
}));

const { GET } = await import('./route');

const USER = { id: 'user-1', email: 'u@example.com' };

function completedSession(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cs_test_1',
    status: 'complete',
    mode: 'subscription',
    customer: 'cus_own',
    subscription: { id: 'sub_1', status: 'active' },
    ...overrides,
  };
}

function get(query: string): Promise<Response> {
  return GET(new Request(`https://app.example.com/api/stripe/checkout/return${query}`));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGuard.mockResolvedValue({ user: USER });
  mockGetStripeCustomerId.mockResolvedValue('cus_own');
  mockSessionsRetrieve.mockResolvedValue(completedSession());
  mockUpsert.mockResolvedValue(undefined);
});

describe('GET /api/stripe/checkout/return', () => {
  it('mirrors the subscription and lands on the success page', async () => {
    const response = await get('?locale=ja&session_id=cs_test_1');

    expect(mockSessionsRetrieve).toHaveBeenCalledWith('cs_test_1', { expand: ['subscription'] });
    expect(mockGuard).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'checkout_return', maxAttempts: 10 })
    );
    expect(mockUpsert).toHaveBeenCalledWith('user-1', { id: 'sub_1', status: 'active' });
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'https://app.example.com/ja/mypage/subscription?toast=subscription_started'
    );
  });

  it('refuses a session whose customer is not the signed-in user with 403 and mirrors nothing', async () => {
    mockSessionsRetrieve.mockResolvedValue(completedSession({ customer: 'cus_someone_else' }));

    const response = await get('?locale=en&session_id=cs_test_1');

    expect(response.status).toBe(403);
    expect(mockUpsert).not.toHaveBeenCalled();
    expect(mockCaptureMessage).toHaveBeenCalledWith(
      expect.stringContaining('cs_test_1'),
      'warning'
    );
  });

  it('refuses when the signed-in user has no Stripe customer at all', async () => {
    mockGetStripeCustomerId.mockResolvedValue(null);

    const response = await get('?locale=en&session_id=cs_test_1');

    expect(response.status).toBe(403);
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('accepts the customer when Stripe returns it as an expanded object', async () => {
    mockSessionsRetrieve.mockResolvedValue(completedSession({ customer: { id: 'cus_own' } }));

    const response = await get('?locale=en&session_id=cs_test_1');

    expect(response.status).toBe(307);
    expect(mockUpsert).toHaveBeenCalledTimes(1);
  });

  it('sends an anonymous visitor to sign in with the subscription page as the return target', async () => {
    const { NextResponse } = await import('next/server');
    mockGuard.mockResolvedValue({
      response: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
    });

    const response = await get('?locale=ja&session_id=cs_test_1');

    expect(response.status).toBe(307);
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.pathname).toBe('/ja/sign-in');
    expect(location.searchParams.get('next')).toBe('/ja/mypage/subscription');
    expect(mockSessionsRetrieve).not.toHaveBeenCalled();
  });

  it('passes a banned or rate-limited guard response through unchanged', async () => {
    const { NextResponse } = await import('next/server');
    mockGuard.mockResolvedValue({
      response: NextResponse.json({ error: 'rateLimited' }, { status: 429 }),
    });

    const response = await get('?locale=en&session_id=cs_test_1');

    expect(response.status).toBe(429);
    expect(mockSessionsRetrieve).not.toHaveBeenCalled();
  });

  it('redirects to the subscription page without a success toast when no session id is given', async () => {
    const response = await get('?locale=en');

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('https://app.example.com/en/mypage/subscription');
    expect(mockSessionsRetrieve).not.toHaveBeenCalled();
  });

  it('rejects a session id that does not look like one before asking Stripe', async () => {
    const response = await get('?locale=en&session_id=%7BCHECKOUT_SESSION_ID%7D');

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('https://app.example.com/en/mypage/subscription');
    expect(mockSessionsRetrieve).not.toHaveBeenCalled();
  });

  it('raises no success toast for a session that has not completed', async () => {
    mockSessionsRetrieve.mockResolvedValue(
      completedSession({ status: 'open', subscription: null })
    );

    const response = await get('?locale=en&session_id=cs_test_1');

    expect(response.headers.get('location')).toBe('https://app.example.com/en/mypage/subscription');
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('still lands on the page when Stripe cannot be reached, leaving the webhook to mirror', async () => {
    mockSessionsRetrieve.mockRejectedValue(new Error('stripe down'));

    const response = await get('?locale=en&session_id=cs_test_1');

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('https://app.example.com/en/mypage/subscription');
    expect(vi.mocked(captureError)).toHaveBeenCalledTimes(1);
  });

  it('still lands on the success page when the mirror write fails', async () => {
    mockUpsert.mockRejectedValue(new Error('db down'));

    const response = await get('?locale=en&session_id=cs_test_1');

    expect(response.headers.get('location')).toBe(
      'https://app.example.com/en/mypage/subscription?toast=subscription_started'
    );
    expect(vi.mocked(captureError)).toHaveBeenCalledTimes(1);
  });

  describe('one-time support (payment mode)', () => {
    function paymentSession(overrides: Record<string, unknown> = {}) {
      return completedSession({
        mode: 'payment',
        subscription: null,
        payment_status: 'paid',
        ...overrides,
      });
    }

    it('lands a completed, paid one-time payment on the support thank-you page and mirrors nothing', async () => {
      mockSessionsRetrieve.mockResolvedValue(paymentSession());

      const response = await get('?locale=ja&session_id=cs_test_1');

      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe(
        'https://app.example.com/ja/support?status=thanks'
      );
      expect(mockUpsert).not.toHaveBeenCalled();
    });

    it('shows no thanks for a completed one-time payment Stripe has not confirmed as paid', async () => {
      mockSessionsRetrieve.mockResolvedValue(paymentSession({ payment_status: 'unpaid' }));

      const response = await get('?locale=en&session_id=cs_test_1');

      expect(response.headers.get('location')).toBe('https://app.example.com/en/support');
      expect(mockUpsert).not.toHaveBeenCalled();
    });

    it('shows no thanks for a one-time payment session that has not completed', async () => {
      mockSessionsRetrieve.mockResolvedValue(paymentSession({ status: 'open' }));

      const response = await get('?locale=en&session_id=cs_test_1');

      expect(response.headers.get('location')).toBe('https://app.example.com/en/support');
      expect(mockUpsert).not.toHaveBeenCalled();
    });

    it("refuses someone else's one-time payment session with 403 before choosing a page", async () => {
      mockSessionsRetrieve.mockResolvedValue(paymentSession({ customer: 'cus_someone_else' }));

      const response = await get('?locale=en&session_id=cs_test_1');

      expect(response.status).toBe(403);
    });
  });

  it('falls back to the default locale for an unsupported locale parameter', async () => {
    const response = await get('?locale=..%2Fadmin&session_id=cs_test_1');

    expect(response.headers.get('location')).toBe(
      'https://app.example.com/en/mypage/subscription?toast=subscription_started'
    );
  });
});
