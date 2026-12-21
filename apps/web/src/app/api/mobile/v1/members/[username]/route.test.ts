import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { mobileError } from '@/lib/mobile-api/response';

import { GET } from './route';

vi.mock('@/lib/mobile-api/auth');

const userHasProfile = vi.fn();
vi.mock('@/lib/auth', () => ({
  userHasProfile: (...args: unknown[]) => userHasProfile(...args),
}));

const loadMobileMemberProfile = vi.fn();
vi.mock('@/lib/mobile-api/member-profile', () => ({
  loadMobileMemberProfile: (...args: unknown[]) => loadMobileMemberProfile(...args),
}));

const params = { params: Promise.resolve({ username: 'alice' }) };
const request = new Request('http://localhost/api/mobile/v1/members/alice');

const PROFILE = {
  member: {
    userId: 'a1',
    username: 'alice',
    displayName: 'Alice',
    avatarUrl: null,
    bio: null,
    flair: null,
    country: 'JP',
    rankSlug: null,
  },
  self: false,
};

describe('GET /api/mobile/v1/members/[username]', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    loadMobileMemberProfile.mockReset().mockResolvedValue(PROFILE);
  });

  it('answers the profile as the signed-in member may see it', async () => {
    const response = await GET(request, params);

    expect(await response.json()).toEqual(PROFILE);
    expect(loadMobileMemberProfile).toHaveBeenCalledWith('u1', 'alice');
  });

  it('refuses a viewer the guard refuses (signed out, suspended) without reading the profile', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: mobileError('unauthorized', 401),
    });

    expect((await GET(request, params)).status).toBe(401);
    expect(loadMobileMemberProfile).not.toHaveBeenCalled();
  });

  it('refuses a member without a username, who could not report or block the member', async () => {
    userHasProfile.mockResolvedValue(false);
    const response = await GET(request, params);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(loadMobileMemberProfile).not.toHaveBeenCalled();
  });

  it('answers 404 for a member the viewer may not be shown', async () => {
    loadMobileMemberProfile.mockResolvedValue(undefined);

    expect((await GET(request, params)).status).toBe(404);
  });
});
