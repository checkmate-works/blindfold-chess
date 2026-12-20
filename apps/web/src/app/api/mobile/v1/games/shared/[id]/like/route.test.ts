import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { DELETE, POST } from './route';

vi.mock('@/lib/mobile-api/auth');

const userHasProfile = vi.fn();
vi.mock('@/lib/auth', () => ({
  userHasProfile: (...args: unknown[]) => userHasProfile(...args),
}));
vi.mock('@/lib/security/rate-limit', () => ({ RATE_LIMITS: { toggleLike: { action: 'like' } } }));

const isMobileSharedGameShown = vi.fn();
const setMobileSharedGameLike = vi.fn();
vi.mock('@/lib/mobile-api/shared-games', () => ({
  isMobileSharedGameShown: (...args: unknown[]) => isMobileSharedGameShown(...args),
  setMobileSharedGameLike: (...args: unknown[]) => setMobileSharedGameLike(...args),
}));

const ID = '33333333-3333-4333-8333-333333333333';
const params = { params: Promise.resolve({ id: ID }) };
const request = (method: string) =>
  new Request(`http://localhost/api/mobile/v1/games/shared/${ID}/like`, {
    method,
    headers: { Authorization: 'Bearer t' },
  });

describe('/api/mobile/v1/games/shared/[id]/like', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    isMobileSharedGameShown.mockReset().mockResolvedValue(true);
    setMobileSharedGameLike.mockReset().mockResolvedValue({ liked: true, likeCount: 4 });
  });

  it('likes with POST under the like rate limit and answers the state', async () => {
    const response = await POST(request('POST'), params);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ liked: true, likeCount: 4 });
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: { action: 'like' },
    });
    expect(isMobileSharedGameShown).toHaveBeenCalledWith('u1', ID);
    expect(setMobileSharedGameLike).toHaveBeenCalledWith('u1', ID, true);
  });

  it('unlikes with DELETE', async () => {
    setMobileSharedGameLike.mockResolvedValueOnce({ liked: false, likeCount: 3 });

    const response = await DELETE(request('DELETE'), params);
    expect(await response.json()).toEqual({ liked: false, likeCount: 3 });
    expect(setMobileSharedGameLike).toHaveBeenCalledWith('u1', ID, false);
  });

  it.each([POST, DELETE])(
    'answers 404 notFound for a game the member may not be shown, writing nothing',
    async (handler) => {
      isMobileSharedGameShown.mockResolvedValueOnce(false);

      const response = await handler(request('POST'), params);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'notFound' });
      expect(setMobileSharedGameLike).not.toHaveBeenCalled();
    }
  );

  it('refuses a member without a username with 403 profileRequired', async () => {
    userHasProfile.mockResolvedValueOnce(false);

    const response = await POST(request('POST'), params);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(isMobileSharedGameShown).not.toHaveBeenCalled();
  });

  it('answers a refused like (a block) with 403', async () => {
    setMobileSharedGameLike.mockResolvedValueOnce({ error: 'moderation.blocked' });

    expect((await POST(request('POST'), params)).status).toBe(403);
  });

  it('answers 503 when the game cannot be read', async () => {
    isMobileSharedGameShown.mockRejectedValueOnce(new Error('db down'));

    expect((await POST(request('POST'), params)).status).toBe(503);
  });
});
