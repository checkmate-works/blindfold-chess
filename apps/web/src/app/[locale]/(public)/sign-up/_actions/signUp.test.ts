import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  SIGN_UP_REGISTRATION_COOKIE,
  SIGN_UP_REGISTRATION_COOKIE_OPTIONS,
} from '@/lib/users/sign-up-registration';

const mockCookieSet = vi.fn();
vi.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ set: mockCookieSet }),
}));

vi.mock('@/config', async (importActual) => ({
  ...(await importActual<typeof import('@/config')>()),
  SITE_URL: 'https://example.test',
}));

const mockGuardByIpRateLimit = vi.fn();
vi.mock('@/lib/security/rate-limit-ip', () => ({
  guardByIpRateLimit: (...args: unknown[]) => mockGuardByIpRateLimit(...args),
}));

const supabase = { auth: {} };
vi.mock('@/lib/supabase/server', () => ({
  createClient: () => Promise.resolve(supabase),
}));

const mockRegisterEmailAccount = vi.fn();
vi.mock('@/lib/users/email-sign-up', () => ({
  registerEmailAccount: (...args: unknown[]) => mockRegisterEmailAccount(...args),
}));

const { signUp } = await import('./signUp');

describe('signUp', () => {
  beforeEach(() => {
    mockGuardByIpRateLimit.mockResolvedValue(null);
    mockRegisterEmailAccount.mockResolvedValue({ ok: true, userId: 'registration-id' });
  });

  it('stores the id of the registration it created in the registration cookie', async () => {
    const result = await signUp('someone@example.com', 'password123');

    expect(result).toEqual({ success: true });
    expect(mockCookieSet).toHaveBeenCalledWith(
      SIGN_UP_REGISTRATION_COOKIE,
      'registration-id',
      SIGN_UP_REGISTRATION_COOKIE_OPTIONS
    );
  });

  it('scopes the registration cookie to the callback and keeps it from scripts', () => {
    expect(SIGN_UP_REGISTRATION_COOKIE_OPTIONS).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: '/auth/callback',
    });
  });

  it('sets no cookie when the Auth server returns no user id', async () => {
    mockRegisterEmailAccount.mockResolvedValue({ ok: true, userId: null });

    expect(await signUp('someone@example.com', 'password123')).toEqual({ success: true });
    expect(mockCookieSet).not.toHaveBeenCalled();
  });

  it('registers through registerEmailAccount with the callback carrying a safe next', async () => {
    await signUp('someone@example.com', 'password123', '/en/games/play');

    expect(mockRegisterEmailAccount).toHaveBeenCalledWith(supabase, {
      email: 'someone@example.com',
      password: 'password123',
      emailRedirectTo: 'https://example.test/auth/callback?next=%2Fen%2Fgames%2Fplay',
    });
  });

  it('drops an unsafe next from the callback', async () => {
    await signUp('someone@example.com', 'password123', 'https://evil.example');

    expect(mockRegisterEmailAccount).toHaveBeenCalledWith(
      supabase,
      expect.objectContaining({ emailRedirectTo: 'https://example.test/auth/callback' })
    );
  });

  it('answers rateLimited from the IP guard without registering', async () => {
    mockGuardByIpRateLimit.mockResolvedValue({ error: 'rateLimited' });

    expect(await signUp('someone@example.com', 'password123')).toEqual({
      error: 'rateLimited',
    });
    expect(mockRegisterEmailAccount).not.toHaveBeenCalled();
    expect(mockCookieSet).not.toHaveBeenCalled();
  });

  it('answers the password rule that failed without registering', async () => {
    expect(await signUp('someone@example.com', 'abcdefgh')).toEqual({
      error: 'password:missingDigit',
    });
    expect(mockRegisterEmailAccount).not.toHaveBeenCalled();
  });

  it.each(['rateLimited', 'password:weak', 'signUpFailed'] as const)(
    'passes the %s registration error through and sets no cookie',
    async (error) => {
      mockRegisterEmailAccount.mockResolvedValue({ ok: false, error });

      expect(await signUp('someone@example.com', 'password123')).toEqual({ error });
      expect(mockCookieSet).not.toHaveBeenCalled();
    }
  );
});
