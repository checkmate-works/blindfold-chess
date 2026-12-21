import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { authorizeMobileMember } from './member-auth';
import { mobileError } from './response';

vi.mock('@/lib/auth');
vi.mock('@/lib/mobile-api/auth');

const request = new Request('http://localhost/api/mobile/v1/blocks');

describe('authorizeMobileMember', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
  });

  it('passes the request and the rate limit on and answers the user', async () => {
    const options = { rateLimit: { action: 'x', maxAttempts: 1, windowMs: 1 } };

    expect(await authorizeMobileMember(request, options)).toEqual({ ok: true, user: { id: 'u1' } });
    expect(authorizeMobileRequest).toHaveBeenCalledWith(request, options);
    expect(userHasProfile).toHaveBeenCalledWith('u1');
  });

  it('hands back the refusal of the token check without looking for a profile', async () => {
    const refusal = { ok: false, response: mobileError('rateLimited', 429) };
    authorizeMobileRequest.mockResolvedValue(refusal);

    expect(await authorizeMobileMember(request)).toBe(refusal);
    expect(userHasProfile).not.toHaveBeenCalled();
  });

  it('refuses a signed-in user without a username', async () => {
    userHasProfile.mockResolvedValue(false);

    const auth = await authorizeMobileMember(request);

    if (auth.ok) throw new Error('expected a refusal');
    expect(auth.response.status).toBe(403);
    expect(await auth.response.json()).toEqual({ error: 'profileRequired' });
  });
});
