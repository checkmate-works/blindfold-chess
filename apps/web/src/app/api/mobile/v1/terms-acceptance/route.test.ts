import { NextResponse } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CURRENT_TERMS_VERSION } from '@/lib/legal/terms';
import { hasAcceptedCurrentTerms, recordTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { GET, OPTIONS, POST } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/legal/terms-acceptance');

const userHasProfile = vi.fn();
vi.mock('@/lib/auth', () => ({
  userHasProfile: (...args: unknown[]) => userHasProfile(...args),
}));
vi.mock('@/lib/security/rate-limit', () => ({ RATE_LIMITS: { acceptTerms: { action: 'x' } } }));

function request(method: string, body?: unknown, platform?: string): Request {
  return new Request('https://example.test/api/mobile/v1/terms-acceptance', {
    method,
    headers: {
      Authorization: 'Bearer token',
      'Content-Type': 'application/json',
      ...(platform ? { 'X-App-Platform': platform } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe('/api/mobile/v1/terms-acceptance', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    vi.mocked(hasAcceptedCurrentTerms).mockResolvedValue(false);
    vi.mocked(recordTermsAcceptance).mockResolvedValue('recorded');
  });

  describe('GET', () => {
    it('answers the current version and whether the member accepted it', async () => {
      const response = await GET(request('GET'));

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        currentVersion: CURRENT_TERMS_VERSION,
        accepted: false,
      });
      expect(hasAcceptedCurrentTerms).toHaveBeenCalledWith('u1');
    });

    it('answers a banned account too', async () => {
      await GET(request('GET'));

      expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
        allowBanned: true,
      });
    });
  });

  describe('POST', () => {
    it('records the version the app showed, with the platform it names', async () => {
      const response = await POST(request('POST', { termsVersion: CURRENT_TERMS_VERSION }, 'ios'));

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        currentVersion: CURRENT_TERMS_VERSION,
        accepted: true,
      });
      expect(recordTermsAcceptance).toHaveBeenCalledWith('u1', CURRENT_TERMS_VERSION, 'ios');
    });

    it('applies the acceptance rate limit and refuses banned accounts', async () => {
      await POST(request('POST', { termsVersion: CURRENT_TERMS_VERSION }));

      expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
        rateLimit: { action: 'x' },
      });
    });

    it('answers 409 and records nothing when the version shown is no longer current', async () => {
      vi.mocked(recordTermsAcceptance).mockResolvedValue('versionMismatch');

      const response = await POST(request('POST', { termsVersion: '2000-01-01' }));

      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: 'termsVersionMismatch' });
    });

    it('answers 403 profileRequired before a username is set', async () => {
      userHasProfile.mockResolvedValue(false);

      const response = await POST(request('POST', { termsVersion: CURRENT_TERMS_VERSION }));

      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: 'profileRequired' });
      expect(recordTermsAcceptance).not.toHaveBeenCalled();
    });

    it('returns the auth failure untouched', async () => {
      authorizeMobileRequest.mockResolvedValue({
        ok: false,
        response: NextResponse.json({ error: 'rateLimited' }, { status: 429 }),
      });

      const response = await POST(request('POST', { termsVersion: CURRENT_TERMS_VERSION }));

      expect(response.status).toBe(429);
      expect(recordTermsAcceptance).not.toHaveBeenCalled();
    });
  });

  it('answers the CORS preflight', () => {
    expect(OPTIONS().status).toBeLessThan(300);
  });
});
