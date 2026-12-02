import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  rememberAppleAuthorizationCode,
  rememberAppleRefreshToken,
} from '@/lib/apple/refresh-tokens';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

import { POST } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/apple/refresh-tokens', () => ({
  rememberAppleAuthorizationCode: vi.fn(),
  rememberAppleRefreshToken: vi.fn(),
}));
vi.mock('@/lib/sentry/capture-error');

const identities = [{ provider: 'apple', identity_data: { sub: 'apple-sub' } }];
const USER = { id: 'user-1', identities };

function post(body: unknown): Request {
  return new Request('https://example.test/api/mobile/v1/apple-token', {
    method: 'POST',
    headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/mobile/v1/apple-token', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authorizeMobileRequest).mockResolvedValue({ ok: true, user: USER as never });
    vi.mocked(rememberAppleAuthorizationCode).mockResolvedValue('stored');
    vi.mocked(rememberAppleRefreshToken).mockResolvedValue('stored');
  });

  it("exchanges the native sheet's authorization code for the caller", async () => {
    const response = await POST(post({ authorizationCode: 'code-1' }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ stored: true });
    expect(rememberAppleAuthorizationCode).toHaveBeenCalledWith({
      userId: 'user-1',
      identities,
      authorizationCode: 'code-1',
    });
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: RATE_LIMITS.rememberAppleToken,
    });
  });

  it("keeps a browser flow's refresh token for the caller", async () => {
    const response = await POST(post({ refreshToken: 'r-1' }));

    expect(await response.json()).toEqual({ stored: true });
    expect(rememberAppleRefreshToken).toHaveBeenCalledWith({
      userId: 'user-1',
      identities,
      refreshToken: 'r-1',
    });
  });

  it('answers stored: false when nothing was kept, with nothing for the app to retry', async () => {
    vi.mocked(rememberAppleAuthorizationCode).mockResolvedValue('notOwnIdentity');

    const response = await POST(post({ authorizationCode: 'code-2' }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ stored: false });
  });

  it('refuses a body with neither field', async () => {
    const response = await POST(post({ authorizationCode: '' }));

    expect(response.status).toBe(400);
    expect(rememberAppleAuthorizationCode).not.toHaveBeenCalled();
    expect(rememberAppleRefreshToken).not.toHaveBeenCalled();
  });
});
