import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockCookies = vi.fn();
vi.mock('next/headers', () => ({
  cookies: () => mockCookies(),
}));

vi.mock('@/config', async (importActual) => ({
  ...(await importActual<typeof import('@/config')>()),
  SITE_URL: 'https://example.test',
}));

const anonClient = { auth: {} };
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => anonClient,
}));

const mockGuardByIpRateLimit = vi.fn();
vi.mock('@/lib/security/rate-limit-ip', () => ({
  guardByIpRateLimit: (...args: unknown[]) => mockGuardByIpRateLimit(...args),
}));

const mockRegisterEmailAccount = vi.fn();
vi.mock('@/lib/users/email-sign-up', () => ({
  registerEmailAccount: (...args: unknown[]) => mockRegisterEmailAccount(...args),
}));

vi.mock('@/lib/sentry/capture-error');

const { POST } = await import('./route');

function post(body: unknown): Request {
  return new Request('https://example.test/api/mobile/v1/sign-up', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const VALID = { email: ' someone@example.com ', password: 'password123' };

describe('POST /api/mobile/v1/sign-up', () => {
  beforeEach(() => {
    mockGuardByIpRateLimit.mockResolvedValue(null);
    mockRegisterEmailAccount.mockResolvedValue({ ok: true, userId: 'registration-id' });
  });

  it('registers through registerEmailAccount, marking the registration as from the app', async () => {
    const response = await POST(post(VALID));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(mockRegisterEmailAccount).toHaveBeenCalledWith(anonClient, {
      email: 'someone@example.com',
      password: 'password123',
      emailRedirectTo: 'https://example.test/auth/callback',
      data: { signup_client: 'mobile' },
    });
  });

  it('sets no registration cookie, since the app keeps none', async () => {
    const response = await POST(post(VALID));

    expect(response.headers.get('set-cookie')).toBeNull();
    expect(mockCookies).not.toHaveBeenCalled();
  });

  it('answers 429 when the per-address sign-up limit is reached', async () => {
    mockRegisterEmailAccount.mockResolvedValue({ ok: false, error: 'rateLimited' });

    const response = await POST(post(VALID));

    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ error: 'rateLimited' });
  });

  it('answers 429 from the IP limit without registering', async () => {
    mockGuardByIpRateLimit.mockResolvedValue({ error: 'rateLimited' });

    const response = await POST(post(VALID));

    expect(response.status).toBe(429);
    expect(mockRegisterEmailAccount).not.toHaveBeenCalled();
  });

  it.each(['password:weak', 'signUpFailed'] as const)(
    'answers 422 with %s when registration fails that way',
    async (error) => {
      mockRegisterEmailAccount.mockResolvedValue({ ok: false, error });

      const response = await POST(post(VALID));

      expect(response.status).toBe(422);
      expect(await response.json()).toEqual({ error });
    }
  );

  it('answers 422 for a password that breaks the rules without registering', async () => {
    const response = await POST(post({ email: 'someone@example.com', password: 'abcdefgh' }));

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'password:missingDigit' });
    expect(mockRegisterEmailAccount).not.toHaveBeenCalled();
  });

  it('answers 422 signUpFailed for a missing email without registering', async () => {
    const response = await POST(post({ password: 'password123' }));

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'signUpFailed' });
    expect(mockRegisterEmailAccount).not.toHaveBeenCalled();
  });
});
