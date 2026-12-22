import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getUserMock as mockGetUser } from '@/lib/supabase/__mocks__/server';

/**
 * `getAuthenticatedUser` is the gate of every page that requires a signed-in
 * member: the mypage pages call it, and so do the pages outside `/mypage`
 * that gate themselves (the proxy only guards `/mypage`, so for those this
 * call is the only thing that turns a guest away). The pages' own tests stub
 * it, so its real behaviour is pinned here.
 */

vi.mock('@/lib/supabase/server');
vi.mock('next/navigation');
// `auth.ts` imports these for its other guards; none is reached below.
vi.mock('@/lib/db', () => ({ db: {}, profiles: {} }));
vi.mock('@/lib/moderation/ban', () => ({ isUserBanned: vi.fn() }));
vi.mock('@/lib/security/rate-limit', () => ({ checkRateLimit: vi.fn() }));
vi.mock('@/lib/current-return-target', () => ({ getCurrentReturnTarget: vi.fn() }));
vi.mock('next-intl/server', () => ({ getLocale: vi.fn() }));
// `React.cache` memoises per request; outside one each test needs its own copy.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T>(fn: T) => fn,
}));

const { redirect } = await import('next/navigation');
const { getLocale } = await import('next-intl/server');
const { getCurrentReturnTarget } = await import('@/lib/current-return-target');
const { getAuthenticatedUser } = await import('./auth');

beforeEach(() => {
  mockGetUser.mockReset();
  vi.mocked(getLocale).mockResolvedValue('ja');
  vi.mocked(getCurrentReturnTarget).mockResolvedValue('/ja/chunks/new/preview');
});

describe('getAuthenticatedUser', () => {
  it('returns the signed-in user without redirecting', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });

    await expect(getAuthenticatedUser()).resolves.toEqual({ id: 'u1' });
    expect(redirect).not.toHaveBeenCalled();
  });

  it('sends a guest to the sign-in page of their locale, remembering the page they asked for', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(getAuthenticatedUser()).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith(
      '/ja/sign-in?toast=sign_in_required&next=%2Fja%2Fchunks%2Fnew%2Fpreview'
    );
  });

  it('still sends a guest to sign-in when the requested page is unknown', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
    vi.mocked(getCurrentReturnTarget).mockResolvedValue(null);

    await expect(getAuthenticatedUser()).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/ja/sign-in?toast=sign_in_required');
  });

  // Failing closed: a lookup that did not confirm a user never lets the page
  // render, whatever the reason the Auth server gave.
  it.each([
    ['the Auth server could not be reached', new AuthRetryableFetchError('fetch failed', 0)],
    ['the session was refused', new AuthApiError('Invalid JWT', 403, 'bad_jwt')],
    ['the account no longer exists', new AuthApiError('User not found', 403, 'user_not_found')],
  ])('turns the visitor away when %s', async (_reason, error) => {
    mockGetUser.mockResolvedValue({ data: { user: null }, error });

    await expect(getAuthenticatedUser()).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledTimes(1);
  });
});
