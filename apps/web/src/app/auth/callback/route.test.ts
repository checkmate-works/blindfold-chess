import { NextResponse } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';
import { logActivityEvent } from '@/lib/users/activity-log';

vi.mock('@/lib/sentry/capture-error');

// `after()` needs a request scope that a unit test does not have; collect the
// callbacks instead and run them where a test asserts on their effect.
const afterCallbacks: (() => Promise<void>)[] = [];
vi.mock('next/server', async (importActual) => ({
  ...(await importActual<typeof import('next/server')>()),
  after: (callback: () => Promise<void>) => {
    afterCallbacks.push(callback);
  },
}));

async function runAfterCallbacks() {
  for (const callback of afterCallbacks.splice(0)) await callback();
}

const mockRememberAppleRefreshToken = vi.fn().mockResolvedValue('stored');
vi.mock('@/lib/apple/refresh-tokens', () => ({
  rememberAppleRefreshToken: (...args: unknown[]) => mockRememberAppleRefreshToken(...args),
}));

const mockComputeAdsHiddenValueForUser = vi.fn().mockResolvedValue(null);
vi.mock('@/lib/ads/ads-hidden-cookie-compute', () => ({
  computeAdsHiddenValueForUser: mockComputeAdsHiddenValueForUser,
}));

const mockUserId = 'test-user-id-12345678';

const mockExchangeCodeForSession = vi.fn();
const mockVerifyOtp = vi.fn();
const mockGetUser = vi.fn();
const mockUpdateUser = vi.fn();
const mockSignOut = vi.fn();

vi.mock('@/lib/users/activity-log');

vi.mock('@/lib/supabase/server', () => ({
  createClient: () =>
    Promise.resolve({
      auth: {
        exchangeCodeForSession: mockExchangeCodeForSession,
        verifyOtp: mockVerifyOtp,
        getUser: mockGetUser,
        updateUser: mockUpdateUser,
        signOut: mockSignOut,
      },
    }),
}));

const mockAdminUpdateUserById = vi.fn();
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: { admin: { updateUserById: mockAdminUpdateUserById } },
  }),
}));

// Values of the sign-up registration cookie and the parked email link on the
// incoming request.
let mockRegistrationCookie: string | undefined;
let mockEmailLinkCookie: string | undefined;
vi.mock('next/headers', async (importActual) => ({
  ...(await importActual<typeof import('next/headers')>()),
  cookies: () =>
    Promise.resolve({
      get: (name: string) => {
        const value =
          name === 'bfc_signup_registration'
            ? mockRegistrationCookie
            : name === 'bfc_email_link'
              ? mockEmailLinkCookie
              : undefined;
        return value === undefined ? undefined : { name, value };
      },
    }),
}));

const mockIsValidOrigin = vi.fn();
vi.mock('@/lib/csrf', () => ({
  isValidOrigin: (request: Request) => mockIsValidOrigin(request),
}));

const mockGetLocaleFromRequest = vi.fn();

vi.mock('@/lib/locale', () => ({
  getLocaleFromRequest: () => mockGetLocaleFromRequest(),
}));

const mockDbSelect = vi.fn();

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => mockDbSelect(),
        }),
      }),
    }),
  },
}));

// Dynamic import so the `vi.mock` calls above are applied before the
// route module evaluates its `server-only` and config imports.
const { GET, POST } = await import('./route');

const mockRedirect = vi.spyOn(NextResponse, 'redirect');

/** The `Set-Cookie` that deletes the registration cookie, if the response has one. */
function registrationCookieDeletion(response: Response): string | undefined {
  return response.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith('bfc_signup_registration='));
}

/** The `Set-Cookie` for the parked email link, if the response has one. */
function emailLinkSetCookie(response: Response): string | undefined {
  return response.headers.getSetCookie().find((cookie) => cookie.startsWith('bfc_email_link='));
}

/** The value a browser would send back for the parked email link. */
function parkedEmailLink(response: Response): string | undefined {
  const cookie = emailLinkSetCookie(response);
  const value = cookie?.slice('bfc_email_link='.length).split(';')[0];
  return value ? decodeURIComponent(value) : undefined;
}

/** The landing page's button: a same-origin form POST with the email type. */
function pressButton(type = 'recovery'): Promise<Response> {
  const body = new FormData();
  body.set('type', type);
  return POST(
    new Request('http://localhost:3000/auth/callback', {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
      body,
    })
  );
}

/**
 * Open an email link the way a browser does: the `GET` parks it and lands on
 * the page, the button posts it back. Returns the `POST` response, with
 * `mockRedirect` holding only the redirects the `POST` made.
 */
async function openEmailLink(request: Request | string): Promise<Response> {
  const parked = await GET(typeof request === 'string' ? new Request(request) : request);
  mockEmailLinkCookie = parkedEmailLink(parked);
  mockRedirect.mockClear();
  const type = new URL(typeof request === 'string' ? request : request.url).searchParams.get(
    'type'
  );
  return pressButton(type ?? undefined);
}

function mockSuccessfulExchange(userId = mockUserId) {
  return {
    error: null,
    data: {
      session: {
        user: { id: userId },
      },
    },
  };
}

describe('Auth callback route', () => {
  beforeEach(() => {
    // Default: falls back to DEFAULT_LOCALE = 'en'
    mockGetLocaleFromRequest.mockResolvedValue('en');
    // Default: user has a profile
    mockDbSelect.mockResolvedValue([{ username: 'alice' }]);
    // Default: no session on this device
    mockGetUser.mockResolvedValue({ data: { user: null } });
    // Default: no sign-up registration cookie, no parked email link
    mockRegistrationCookie = undefined;
    mockEmailLinkCookie = undefined;
    mockIsValidOrigin.mockReturnValue(true);
    mockUpdateUser.mockResolvedValue({ data: { user: { id: mockUserId } }, error: null });
    mockSignOut.mockResolvedValue({ error: null });
    mockAdminUpdateUserById.mockResolvedValue({ data: { user: null }, error: null });
    afterCallbacks.length = 0;
  });

  describe('successful code exchange', () => {
    it('should redirect to /en/mypage with toast param when no next parameter is provided', async () => {
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request('http://localhost:3000/auth/callback?code=test-code');
      await GET(request);

      expect(mockExchangeCodeForSession).toHaveBeenCalledWith('test-code');
      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/en/mypage');
      expect(redirectUrl.searchParams.get('toast')).toBe('login_success');
    });

    it('should redirect to /ja/mypage with toast param when locale cookie is ja', async () => {
      mockGetLocaleFromRequest.mockResolvedValue('ja');
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request('http://localhost:3000/auth/callback?code=test-code');
      await GET(request);

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/ja/mypage');
      expect(redirectUrl.searchParams.get('toast')).toBe('login_success');
    });

    it('should redirect to the next parameter path with toast param on success', async () => {
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?code=test-code&next=/en/games/play'
      );
      await GET(request);

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/en/games/play');
      expect(redirectUrl.searchParams.get('toast')).toBe('login_success');
    });
  });

  describe('open redirect protection', () => {
    it('should redirect to default when next parameter is an absolute URL', async () => {
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?code=test-code&next=https://evil.com'
      );
      await GET(request);

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/en/mypage');
      expect(redirectUrl.searchParams.get('toast')).toBe('login_success');
    });

    it('should redirect to default when next parameter uses protocol-relative URL (//)', async () => {
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?code=test-code&next=//evil.com'
      );
      await GET(request);

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/en/mypage');
      expect(redirectUrl.searchParams.get('toast')).toBe('login_success');
    });

    it('should allow paths that start with a single slash', async () => {
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?code=test-code&next=/ja/settings'
      );
      await GET(request);

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/ja/settings');
      expect(redirectUrl.searchParams.get('toast')).toBe('login_success');
    });
  });

  describe('new user without profile', () => {
    it('should redirect to setup-username when no profile exists', async () => {
      mockDbSelect.mockResolvedValue([]);
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request('http://localhost:3000/auth/callback?code=test-code');
      await GET(request);

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/en/mypage/setup-username');
    });

    it('should redirect to setup-username with correct locale', async () => {
      mockGetLocaleFromRequest.mockResolvedValue('ja');
      mockDbSelect.mockResolvedValue([]);
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request('http://localhost:3000/auth/callback?code=test-code');
      await GET(request);

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/ja/mypage/setup-username');
    });

    it('drops any next when routing a new user to setup-username — onboarding is unconditional', async () => {
      // Threading next through username setup was tried and abandoned (the
      // email-confirmation hop makes it unreliable); in-app surfaces pick
      // the funnel back up instead.
      mockDbSelect.mockResolvedValue([]);
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const next = '/en/games/shared/abc?claim=1';
      const request = new Request(
        `http://localhost:3000/auth/callback?code=test-code&next=${encodeURIComponent(next)}`
      );
      await GET(request);

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/en/mypage/setup-username');
      expect(redirectUrl.searchParams.get('next')).toBeNull();
    });
  });

  describe('error handling', () => {
    it('should redirect to sign-in with error when code exchange fails', async () => {
      mockExchangeCodeForSession.mockResolvedValue({ error: new Error('Invalid code') });

      const request = new Request('http://localhost:3000/auth/callback?code=invalid-code');
      await GET(request);

      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/en/sign-in?error=auth_callback_error'
      );
    });

    it('should redirect to sign-in with locale-aware error when locale cookie is ja', async () => {
      mockGetLocaleFromRequest.mockResolvedValue('ja');
      mockExchangeCodeForSession.mockResolvedValue({ error: new Error('Invalid code') });

      const request = new Request('http://localhost:3000/auth/callback?code=invalid-code');
      await GET(request);

      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/ja/sign-in?error=auth_callback_error'
      );
    });

    it('should redirect to sign-in with error when no code is provided', async () => {
      const request = new Request('http://localhost:3000/auth/callback');
      await GET(request);

      expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/en/sign-in?error=auth_callback_error'
      );
    });

    it('should redirect to sign-in with error when code is empty', async () => {
      const request = new Request('http://localhost:3000/auth/callback?code=');
      await GET(request);

      expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/en/sign-in?error=auth_callback_error'
      );
    });
  });

  describe('locale detection', () => {
    it('should use locale returned by getLocaleFromRequest', async () => {
      mockGetLocaleFromRequest.mockResolvedValue('en');
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request('http://localhost:3000/auth/callback?code=test-code');
      await GET(request);

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/en/mypage');
      expect(redirectUrl.searchParams.get('toast')).toBe('login_success');
    });
  });

  describe('toast parameter behavior', () => {
    it('should not include toast param on error redirect', async () => {
      mockExchangeCodeForSession.mockResolvedValue({ error: new Error('fail') });

      const request = new Request('http://localhost:3000/auth/callback?code=bad');
      await GET(request);

      const redirectArg = mockRedirect.mock.calls[0][0] as string;
      expect(redirectArg).not.toContain('toast=');
    });

    it('should include toast=login_success as the only extra param on default success redirect', async () => {
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request('http://localhost:3000/auth/callback?code=test-code');
      await GET(request);

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      const paramKeys = Array.from(redirectUrl.searchParams.keys());
      expect(paramKeys).toEqual(['toast']);
      expect(redirectUrl.searchParams.get('toast')).toBe('login_success');
    });

    it('should preserve only toast param when next has no query string', async () => {
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?code=test-code&next=/ja/mypage'
      );
      await GET(request);

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/ja/mypage');
      expect(redirectUrl.searchParams.get('toast')).toBe('login_success');
    });
  });

  describe('activity logging', () => {
    it('should log login activity event on successful authentication', async () => {
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request('http://localhost:3000/auth/callback?code=test-code');
      await GET(request);

      expect(logActivityEvent).toHaveBeenCalledWith({
        userId: mockUserId,
        action: 'login',
      });
    });

    it('should not log activity event when code exchange fails', async () => {
      mockExchangeCodeForSession.mockResolvedValue({ error: new Error('Invalid code') });

      const request = new Request('http://localhost:3000/auth/callback?code=invalid-code');
      await GET(request);

      expect(logActivityEvent).not.toHaveBeenCalled();
    });

    it('should not log activity event when no code is provided', async () => {
      const request = new Request('http://localhost:3000/auth/callback');
      await GET(request);

      expect(logActivityEvent).not.toHaveBeenCalled();
    });
  });

  describe('signup email confirmation (token_hash + type=signup)', () => {
    // These cases open the link in the browser that registered: the
    // registration cookie names the user being confirmed.
    beforeEach(() => {
      mockRegistrationCookie = mockUserId;
    });

    it('should verify OTP and redirect to mypage with toast on success', async () => {
      mockVerifyOtp.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?token_hash=abc123&type=signup'
      );
      await openEmailLink(request);

      expect(mockVerifyOtp).toHaveBeenCalledWith({
        token_hash: 'abc123',
        type: 'signup',
      });
      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/en/mypage');
      expect(redirectUrl.searchParams.get('toast')).toBe('login_success');
    });

    it('should redirect to setup-username when new user has no profile', async () => {
      mockDbSelect.mockResolvedValue([]);
      mockVerifyOtp.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?token_hash=abc123&type=signup'
      );
      await openEmailLink(request);

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/en/mypage/setup-username');
    });

    it('should log activity event on successful signup verification', async () => {
      mockVerifyOtp.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?token_hash=abc123&type=signup'
      );
      await openEmailLink(request);

      expect(logActivityEvent).toHaveBeenCalledWith({
        userId: mockUserId,
        action: 'login',
      });
    });

    it('lands on the invalid state of the email-link page when signup verification fails', async () => {
      mockVerifyOtp.mockResolvedValue({ error: new Error('Invalid OTP') });

      const request = new Request(
        'http://localhost:3000/auth/callback?token_hash=invalid&type=signup'
      );
      await openEmailLink(request);

      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/en/email-link?type=signup&error=invalid'
      );
    });

    it('should use locale for signup verification redirect', async () => {
      mockGetLocaleFromRequest.mockResolvedValue('ja');
      mockVerifyOtp.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?token_hash=abc123&type=signup'
      );
      await openEmailLink(request);

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/ja/mypage');
    });

    it('should not call exchangeCodeForSession when token_hash is present', async () => {
      mockVerifyOtp.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?token_hash=abc123&type=signup'
      );
      await openEmailLink(request);

      expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
    });

    it('keeps the registration password and honours next when the cookie names the confirmed user', async () => {
      mockVerifyOtp.mockResolvedValue(mockSuccessfulExchange());

      await openEmailLink(
        new Request(
          'http://localhost:3000/auth/callback?token_hash=abc123&type=signup&next=/en/games/play'
        )
      );

      expect(mockUpdateUser).not.toHaveBeenCalled();
      expect(mockAdminUpdateUserById).not.toHaveBeenCalled();
      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/en/games/play');
    });

    it('clears the registration cookie on the callback path after a matching confirmation', async () => {
      mockVerifyOtp.mockResolvedValue(mockSuccessfulExchange());

      const response = await openEmailLink(
        new Request('http://localhost:3000/auth/callback?token_hash=abc123&type=signup')
      );

      expect(registrationCookieDeletion(response)).toMatch(/Path=\/auth\/callback/);
    });

    it('leaves the registration cookie in place when the link is invalid', async () => {
      mockVerifyOtp.mockResolvedValue({ error: new Error('Invalid OTP') });

      const response = await openEmailLink(
        new Request('http://localhost:3000/auth/callback?token_hash=invalid&type=signup')
      );

      expect(registrationCookieDeletion(response)).toBeUndefined();
      expect(mockUpdateUser).not.toHaveBeenCalled();
    });
  });

  describe('signup confirmation from a browser that did not register', () => {
    const SIGNUP_URL = 'http://localhost:3000/auth/callback?token_hash=abc123&type=signup';

    function replacedPassword(): string {
      const [[attributes]] = mockUpdateUser.mock.calls as [[{ password: string }]];
      return attributes.password;
    }

    it.each([
      ['there is no registration cookie', undefined],
      ['the registration cookie names another user', 'someone-else-id'],
    ])(
      'replaces the registration password and asks for a new one when %s',
      async (_case, cookie) => {
        mockRegistrationCookie = cookie;
        mockVerifyOtp.mockResolvedValue(mockSuccessfulExchange());

        await openEmailLink(new Request(SIGNUP_URL));

        expect(mockUpdateUser).toHaveBeenCalledTimes(1);
        const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
        expect(redirectUrl.pathname).toBe('/en/reset-password');
        expect(redirectUrl.searchParams.get('mode')).toBe('after-sign-up');
      }
    );

    it('replaces the password with a long random one that has a letter and a digit', async () => {
      mockVerifyOtp.mockResolvedValue(mockSuccessfulExchange());

      await openEmailLink(new Request(SIGNUP_URL));
      const first = replacedPassword();
      mockUpdateUser.mockClear();
      await openEmailLink(new Request(SIGNUP_URL));
      const second = replacedPassword();

      expect(first.length).toBeGreaterThanOrEqual(40);
      expect(first).toMatch(/[a-zA-Z]/);
      expect(first).toMatch(/[0-9]/);
      expect(first).not.toBe(second);
    });

    it('uses the locale and drops next on the way to choosing a password', async () => {
      mockGetLocaleFromRequest.mockResolvedValue('ja');
      mockVerifyOtp.mockResolvedValue(mockSuccessfulExchange());

      await openEmailLink(new Request(`${SIGNUP_URL}&next=/ja/games/play`));

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/ja/reset-password');
      expect(redirectUrl.searchParams.get('next')).toBeNull();
    });

    it('records the sign-in and clears the registration cookie', async () => {
      mockRegistrationCookie = 'someone-else-id';
      mockVerifyOtp.mockResolvedValue(mockSuccessfulExchange());

      const response = await openEmailLink(new Request(SIGNUP_URL));

      expect(logActivityEvent).toHaveBeenCalledWith({ userId: mockUserId, action: 'login' });
      expect(registrationCookieDeletion(response)).toMatch(/Path=\/auth\/callback/);
    });

    it('does not touch the password through the Admin API when updateUser succeeds', async () => {
      mockVerifyOtp.mockResolvedValue(mockSuccessfulExchange());

      await openEmailLink(new Request(SIGNUP_URL));

      expect(mockAdminUpdateUserById).not.toHaveBeenCalled();
      expect(mockSignOut).not.toHaveBeenCalled();
    });

    it('falls back to the Admin API, signs out and shows the sign-in error when updateUser fails', async () => {
      mockVerifyOtp.mockResolvedValue(mockSuccessfulExchange());
      mockUpdateUser.mockResolvedValue({ data: { user: null }, error: new Error('boom') });

      await openEmailLink(new Request(SIGNUP_URL));

      expect(captureError).toHaveBeenCalled();
      expect(mockAdminUpdateUserById).toHaveBeenCalledWith(mockUserId, {
        password: expect.stringMatching(/^(?=.*[a-zA-Z])(?=.*[0-9]).{40,}$/),
      });
      expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/en/sign-in?error=auth_callback_error'
      );
      expect(logActivityEvent).not.toHaveBeenCalled();
    });

    it('still signs out and shows the sign-in error when the Admin API fallback throws', async () => {
      mockVerifyOtp.mockResolvedValue(mockSuccessfulExchange());
      mockUpdateUser.mockResolvedValue({ data: { user: null }, error: new Error('boom') });
      mockAdminUpdateUserById.mockRejectedValue(new Error('timeout'));

      await openEmailLink(new Request(SIGNUP_URL));

      expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/en/sign-in?error=auth_callback_error'
      );
    });
  });

  describe('PKCE recovery flow (code + type=recovery)', () => {
    it('should redirect to reset-password when code exchange succeeds with type=recovery', async () => {
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?code=pkce-recovery-code&type=recovery'
      );
      await openEmailLink(request);

      expect(mockExchangeCodeForSession).toHaveBeenCalledWith('pkce-recovery-code');
      expect(mockRedirect).toHaveBeenCalledWith('http://localhost:3000/en/reset-password');
    });

    it('should use locale for PKCE recovery redirect', async () => {
      mockGetLocaleFromRequest.mockResolvedValue('ja');
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?code=pkce-recovery-code&type=recovery'
      );
      await openEmailLink(request);

      expect(mockRedirect).toHaveBeenCalledWith('http://localhost:3000/ja/reset-password');
    });

    it('should not log activity event for PKCE recovery flow', async () => {
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?code=pkce-recovery-code&type=recovery'
      );
      await openEmailLink(request);

      expect(logActivityEvent).not.toHaveBeenCalled();
    });

    it('should not check profile for PKCE recovery flow', async () => {
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?code=pkce-recovery-code&type=recovery'
      );
      await openEmailLink(request);

      expect(mockDbSelect).not.toHaveBeenCalled();
    });

    it('lands on the invalid state of the email-link page when the PKCE recovery code exchange fails', async () => {
      mockExchangeCodeForSession.mockResolvedValue({ error: new Error('Invalid code') });

      const request = new Request(
        'http://localhost:3000/auth/callback?code=bad-recovery-code&type=recovery'
      );
      await openEmailLink(request);

      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/en/email-link?type=recovery&error=invalid'
      );
    });
  });

  describe('code with unknown type parameter', () => {
    it('should treat code with unknown type as normal OAuth flow', async () => {
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request('http://localhost:3000/auth/callback?code=oauth-code&type=foo');
      await GET(request);

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/en/mypage');
      expect(redirectUrl.searchParams.get('toast')).toBe('login_success');
      expect(logActivityEvent).toHaveBeenCalledWith({
        userId: mockUserId,
        action: 'login',
      });
    });

    it('should treat code with type=signup as normal OAuth flow (not token_hash signup)', async () => {
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request(
        'http://localhost:3000/auth/callback?code=oauth-code&type=signup'
      );
      await GET(request);

      expect(mockVerifyOtp).not.toHaveBeenCalled();
      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/en/mypage');
      expect(redirectUrl.searchParams.get('toast')).toBe('login_success');
    });
  });

  describe('ads-hidden cookie compute isolation', () => {
    it('still returns a success redirect when computeAdsHiddenValueForUser rejects', async () => {
      const computeError = new Error('ads-hidden DB blip');
      mockComputeAdsHiddenValueForUser.mockRejectedValueOnce(computeError);
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request('http://localhost:3000/auth/callback?code=test-code');
      const response = await GET(request);

      // Sign-in must not fail over a cosmetic cookie concern.
      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/en/mypage');
      expect(redirectUrl.searchParams.get('toast')).toBe('login_success');

      // The ads-hidden cookie is deleted (null) — the user may see ads for
      // a few page loads until `getSessionUser()` self-corrects the state.
      // `NextResponse.cookies.delete()` encodes the deletion as an empty-
      // value cookie with an expired `expires` (Epoch 0). That is the
      // client's instruction to drop the cookie.
      const cookie = response.cookies.get('bfc_ads_hidden');
      expect(cookie?.value).toBe('');
      expect(cookie?.expires && new Date(cookie.expires).getTime()).toBe(0);

      // The regression must be observable in operations.
      expect(vi.mocked(captureError)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(captureError)).toHaveBeenCalledWith(computeError, expect.any(String));
    });

    it('logs activity and queries the profile even when ads-hidden compute rejects', async () => {
      mockComputeAdsHiddenValueForUser.mockRejectedValueOnce(new Error('ads-hidden DB blip'));
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      const request = new Request('http://localhost:3000/auth/callback?code=test-code');
      await GET(request);

      // Unchanged contract: login is logged and the profile is checked.
      expect(logActivityEvent).toHaveBeenCalledWith({
        userId: mockUserId,
        action: 'login',
      });
      expect(mockDbSelect).toHaveBeenCalled();
    });
  });

  describe('password recovery (token_hash + type=recovery)', () => {
    it('should verify OTP and redirect to reset-password page on success', async () => {
      mockVerifyOtp.mockResolvedValue({ error: null });

      const request = new Request(
        'http://localhost:3000/auth/callback?token_hash=recovery123&type=recovery'
      );
      await openEmailLink(request);

      expect(mockVerifyOtp).toHaveBeenCalledWith({
        token_hash: 'recovery123',
        type: 'recovery',
      });
      expect(mockRedirect).toHaveBeenCalledWith('http://localhost:3000/en/reset-password');
    });

    it('should use locale for recovery redirect', async () => {
      mockGetLocaleFromRequest.mockResolvedValue('ja');
      mockVerifyOtp.mockResolvedValue({ error: null });

      const request = new Request(
        'http://localhost:3000/auth/callback?token_hash=recovery123&type=recovery'
      );
      await openEmailLink(request);

      expect(mockRedirect).toHaveBeenCalledWith('http://localhost:3000/ja/reset-password');
    });

    it('lands on the invalid state of the email-link page when recovery verification fails, even signed in', async () => {
      mockVerifyOtp.mockResolvedValue({ error: new Error('Invalid token') });
      mockGetUser.mockResolvedValue({ data: { user: { id: mockUserId } } });

      const request = new Request(
        'http://localhost:3000/auth/callback?token_hash=invalid&type=recovery'
      );
      await openEmailLink(request);

      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/en/email-link?type=recovery&error=invalid'
      );
    });

    it('should not call exchangeCodeForSession for recovery flow', async () => {
      mockVerifyOtp.mockResolvedValue({ error: null });

      const request = new Request(
        'http://localhost:3000/auth/callback?token_hash=recovery123&type=recovery'
      );
      await openEmailLink(request);

      expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
    });
  });

  describe('email change (token_hash + type=email_change)', () => {
    const url = 'http://localhost:3000/auth/callback?token_hash=change123&type=email_change';

    it('sends the first link (no session issued) to the account page with a pending notice when signed in', async () => {
      mockVerifyOtp.mockResolvedValue({ error: null, data: { session: null } });
      mockGetUser.mockResolvedValue({ data: { user: { id: mockUserId } } });

      await openEmailLink(new Request(url));

      expect(mockVerifyOtp).toHaveBeenCalledWith({ token_hash: 'change123', type: 'email_change' });
      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/en/mypage/account?notice=emailChangePending'
      );
      expect(logActivityEvent).not.toHaveBeenCalled();
    });

    it('sends the first link through sign-in with the account page as return path when signed out', async () => {
      mockVerifyOtp.mockResolvedValue({ error: null, data: { session: null } });

      await openEmailLink(new Request(url));

      const target = mockRedirect.mock.calls[0][0] as string;
      const redirectUrl = new URL(target);
      expect(redirectUrl.pathname).toBe('/en/sign-in');
      expect(redirectUrl.searchParams.get('next')).toBe(
        '/en/mypage/account?notice=emailChangePending'
      );
    });

    it('completes on the second link (session issued), records the change and lands with a done notice', async () => {
      mockGetLocaleFromRequest.mockResolvedValue('ja');
      mockVerifyOtp.mockResolvedValue({
        error: null,
        data: { session: { user: { id: mockUserId } } },
      });

      await openEmailLink(new Request(url));

      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/ja/mypage/account?notice=emailChangeDone'
      );
      expect(logActivityEvent).toHaveBeenCalledWith({ userId: mockUserId, action: 'change_email' });
    });

    it('reports an invalid link on the account page when signed in', async () => {
      mockVerifyOtp.mockResolvedValue({ error: new Error('Invalid token'), data: {} });
      mockGetUser.mockResolvedValue({ data: { user: { id: mockUserId } } });

      await openEmailLink(new Request(url));

      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/en/mypage/account?notice=emailChangeLinkInvalid'
      );
    });

    it('falls back to the sign-in error when the link is invalid and nobody is signed in', async () => {
      mockVerifyOtp.mockResolvedValue({ error: new Error('Invalid token'), data: {} });

      await openEmailLink(new Request(url));

      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/en/sign-in?error=auth_callback_error'
      );
    });

    it('does not exchange a code for the email change flow', async () => {
      mockVerifyOtp.mockResolvedValue({ error: null, data: { session: null } });

      await openEmailLink(new Request(url));

      expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
    });
  });

  describe('email links are used on the button press, not on opening', () => {
    const RECOVERY_URL = 'http://localhost:3000/auth/callback?token_hash=recovery123&type=recovery';

    it.each([
      ['a token_hash link', RECOVERY_URL, 'recovery'],
      [
        'a sign-up confirmation',
        'http://localhost:3000/auth/callback?token_hash=abc123&type=signup',
        'signup',
      ],
      [
        'an email-change link',
        'http://localhost:3000/auth/callback?token_hash=change123&type=email_change',
        'email_change',
      ],
      [
        'the PKCE return of a ConfirmationURL recovery email',
        'http://localhost:3000/auth/callback?code=pkce-recovery-code&type=recovery',
        'recovery',
      ],
    ])('opening %s calls nothing and lands on the page', async (_case, url, type) => {
      mockGetLocaleFromRequest.mockResolvedValue('ja');

      const response = await GET(new Request(url));

      expect(mockVerifyOtp).not.toHaveBeenCalled();
      expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
      expect(response.status).toBe(303);
      expect(response.headers.get('location')).toBe(
        `http://localhost:3000/ja/email-link?type=${type}`
      );
    });

    it('keeps the token out of the page URL, in an httpOnly cookie for the callback only', async () => {
      const response = await GET(new Request(RECOVERY_URL));

      expect(response.headers.get('location')).not.toContain('recovery123');
      const cookie = emailLinkSetCookie(response);
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/Path=\/auth\/callback/);
      expect(parkedEmailLink(response)).toContain('recovery123');
    });

    it('gives the same answer to the same link requested twice, as a mail app may do', async () => {
      const first = await GET(new Request(RECOVERY_URL));
      const second = await GET(new Request(RECOVERY_URL));

      expect(second.headers.get('location')).toBe(first.headers.get('location'));
      expect(parkedEmailLink(second)).toBe(parkedEmailLink(first));
      expect(mockVerifyOtp).not.toHaveBeenCalled();
    });

    it('uses the parked link on the press, clears it, and redirects with a 303', async () => {
      mockVerifyOtp.mockResolvedValue({ error: null });

      const response = await openEmailLink(RECOVERY_URL);

      expect(mockVerifyOtp).toHaveBeenCalledWith({ token_hash: 'recovery123', type: 'recovery' });
      expect(response.status).toBe(303);
      expect(response.headers.get('location')).toBe('http://localhost:3000/en/reset-password');
      expect(emailLinkSetCookie(response)).toMatch(/Path=\/auth\/callback/);
      expect(emailLinkSetCookie(response)).toMatch(/Expires=Thu, 01 Jan 1970|Max-Age=0/);
    });

    it.each([
      ['signed out', null],
      ['signed in', { id: mockUserId }],
    ])(
      'shows the invalid state when nothing is parked (%s), such as a second press',
      async (_case, user) => {
        mockGetUser.mockResolvedValue({ data: { user } });

        const response = await pressButton('recovery');

        expect(mockVerifyOtp).not.toHaveBeenCalled();
        expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
        expect(response.status).toBe(303);
        expect(response.headers.get('location')).toBe(
          'http://localhost:3000/en/email-link?type=recovery&error=invalid'
        );
      }
    );

    it('refuses a press from another origin without touching the parked link', async () => {
      mockEmailLinkCookie = JSON.stringify({ type: 'recovery', next: null, tokenHash: 'abc' });
      mockIsValidOrigin.mockReturnValue(false);

      const response = await pressButton('recovery');

      expect(response.status).toBe(403);
      expect(mockVerifyOtp).not.toHaveBeenCalled();
      expect(emailLinkSetCookie(response)).toBeUndefined();
    });

    it('ignores a parked value that is not a link of ours', async () => {
      mockEmailLinkCookie = JSON.stringify({ type: 'magiclink', next: null, tokenHash: 'abc' });

      const response = await pressButton('signup');

      expect(mockVerifyOtp).not.toHaveBeenCalled();
      expect(response.headers.get('location')).toBe(
        'http://localhost:3000/en/email-link?type=signup&error=invalid'
      );
    });
  });

  describe('Google link return (link=google)', () => {
    it('exchanges the code, records link_identity (not login) and lands with a linked notice', async () => {
      mockExchangeCodeForSession.mockResolvedValue(mockSuccessfulExchange());

      await GET(new Request('http://localhost:3000/auth/callback?link=google&code=abc'));

      expect(mockExchangeCodeForSession).toHaveBeenCalledWith('abc');
      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/en/mypage/account?notice=linkedGoogle'
      );
      expect(logActivityEvent).toHaveBeenCalledWith({
        userId: mockUserId,
        action: 'link_identity',
        metadata: { provider: 'google' },
      });
      expect(logActivityEvent).not.toHaveBeenCalledWith(
        expect.objectContaining({ action: 'login' })
      );
      expect(mockDbSelect).not.toHaveBeenCalled();
    });

    it('reports a duplicate when the auth server says identity_already_exists', async () => {
      await GET(
        new Request(
          'http://localhost:3000/auth/callback?link=google&error=server_error&error_code=identity_already_exists'
        )
      );

      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/en/mypage/account?notice=linkDuplicate'
      );
      expect(mockExchangeCodeForSession).not.toHaveBeenCalled();
    });

    it('reports a failure for any other error or a missing code', async () => {
      await GET(new Request('http://localhost:3000/auth/callback?link=google&error=access_denied'));
      expect(mockRedirect).toHaveBeenLastCalledWith(
        'http://localhost:3000/en/mypage/account?notice=linkFailed'
      );

      await GET(new Request('http://localhost:3000/auth/callback?link=google'));
      expect(mockRedirect).toHaveBeenLastCalledWith(
        'http://localhost:3000/en/mypage/account?notice=linkFailed'
      );
    });

    it('reports a failure when the code exchange fails', async () => {
      mockGetLocaleFromRequest.mockResolvedValue('ja');
      mockExchangeCodeForSession.mockResolvedValue({ error: new Error('bad code'), data: {} });

      await GET(new Request('http://localhost:3000/auth/callback?link=google&code=abc'));

      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/ja/mypage/account?notice=linkFailed'
      );
    });
  });

  describe('Apple refresh token', () => {
    const identities = [{ provider: 'apple', identity_data: { sub: 'apple-sub' } }];

    function appleSession() {
      return {
        error: null,
        data: {
          session: {
            user: { id: mockUserId, identities },
            provider_refresh_token: 'apple-refresh',
          },
        },
      };
    }

    it('keeps the token of an Apple sign-in after the redirect has gone out', async () => {
      mockExchangeCodeForSession.mockResolvedValue(appleSession());

      await GET(new Request('http://localhost:3000/auth/callback?code=abc&provider=apple'));
      expect(mockRememberAppleRefreshToken).not.toHaveBeenCalled();
      await runAfterCallbacks();

      expect(mockRememberAppleRefreshToken).toHaveBeenCalledWith({
        userId: mockUserId,
        identities,
        refreshToken: 'apple-refresh',
      });
    });

    it('keeps nothing from a sign-in that did not come through the Apple button', async () => {
      mockExchangeCodeForSession.mockResolvedValue(appleSession());

      await GET(new Request('http://localhost:3000/auth/callback?code=abc'));
      await runAfterCallbacks();

      expect(mockRememberAppleRefreshToken).not.toHaveBeenCalled();
    });

    it('keeps the token of an Apple link and lands with the Apple notice', async () => {
      mockExchangeCodeForSession.mockResolvedValue(appleSession());

      await GET(new Request('http://localhost:3000/auth/callback?link=apple&code=abc'));
      await runAfterCallbacks();

      expect(mockRedirect).toHaveBeenCalledWith(
        'http://localhost:3000/en/mypage/account?notice=linkedApple'
      );
      expect(logActivityEvent).toHaveBeenCalledWith({
        userId: mockUserId,
        action: 'link_identity',
        metadata: { provider: 'apple' },
      });
      expect(mockRememberAppleRefreshToken).toHaveBeenCalled();
    });

    it('still signs the user in when the token cannot be kept', async () => {
      mockExchangeCodeForSession.mockResolvedValue(appleSession());
      mockRememberAppleRefreshToken.mockRejectedValueOnce(new Error('fetch failed'));

      await GET(new Request('http://localhost:3000/auth/callback?code=abc&provider=apple'));
      await runAfterCallbacks();

      const redirectUrl = mockRedirect.mock.calls[0][0] as URL;
      expect(redirectUrl.pathname).toBe('/en/mypage');
      expect(captureError).toHaveBeenCalled();
    });
  });
});
