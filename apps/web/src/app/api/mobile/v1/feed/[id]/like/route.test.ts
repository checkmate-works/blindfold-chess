import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { DELETE, POST } from './route';

vi.mock('@/lib/auth');
vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/security/rate-limit', () => ({ RATE_LIMITS: { toggleLike: { action: 'like' } } }));

const readLikeableFeedItem = vi.fn();
const setMobileFeedItemLike = vi.fn();
vi.mock('@/lib/mobile-api/feed', () => ({
  readLikeableFeedItem: (...args: unknown[]) => readLikeableFeedItem(...args),
  setMobileFeedItemLike: (...args: unknown[]) => setMobileFeedItemLike(...args),
}));

const ID = '33333333-3333-4333-8333-333333333333';
const ITEM = { id: ID, entityType: 'member_joined' };
const params = { params: Promise.resolve({ id: ID }) };
const request = (method: string) =>
  new Request(`http://localhost/api/mobile/v1/feed/${ID}/like`, {
    method,
    headers: { Authorization: 'Bearer t' },
  });

describe('/api/mobile/v1/feed/[id]/like', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    readLikeableFeedItem.mockReset().mockResolvedValue(ITEM);
    setMobileFeedItemLike.mockReset().mockResolvedValue({ liked: true, likeCount: 4 });
  });

  it('likes with POST under the like rate limit and answers the state', async () => {
    const response = await POST(request('POST'), params);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ liked: true, likeCount: 4 });
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: { action: 'like' },
    });
    expect(readLikeableFeedItem).toHaveBeenCalledWith('u1', ID);
    expect(setMobileFeedItemLike).toHaveBeenCalledWith('u1', ITEM, true);
  });

  it('unlikes with DELETE', async () => {
    setMobileFeedItemLike.mockResolvedValueOnce({ liked: false, likeCount: 3 });

    const response = await DELETE(request('DELETE'), params);
    expect(await response.json()).toEqual({ liked: false, likeCount: 3 });
    expect(setMobileFeedItemLike).toHaveBeenCalledWith('u1', ITEM, false);
  });

  it.each([POST, DELETE])(
    'answers 404 notFound for an item that takes no like from the member, writing nothing',
    async (handler) => {
      readLikeableFeedItem.mockResolvedValueOnce(null);

      const response = await handler(request('POST'), params);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'notFound' });
      expect(setMobileFeedItemLike).not.toHaveBeenCalled();
    }
  );

  it('answers 404 when the item was deleted before the like was written', async () => {
    setMobileFeedItemLike.mockResolvedValueOnce({ error: 'notFound' });

    expect((await POST(request('POST'), params)).status).toBe(404);
  });

  it.each([
    [401, 'unauthorized'],
    [403, 'banned'],
  ])('answers the guard’s %i %s as is, reading nothing', async (status, error) => {
    authorizeMobileRequest.mockResolvedValueOnce({
      ok: false,
      response: Response.json({ error }, { status }),
    });

    const response = await POST(request('POST'), params);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    expect(readLikeableFeedItem).not.toHaveBeenCalled();
  });

  it('refuses a member without a username with 403 profileRequired', async () => {
    userHasProfile.mockResolvedValueOnce(false);

    const response = await POST(request('POST'), params);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(readLikeableFeedItem).not.toHaveBeenCalled();
  });

  it('answers 503 when the item cannot be read', async () => {
    readLikeableFeedItem.mockRejectedValueOnce(new Error('db down'));

    expect((await POST(request('POST'), params)).status).toBe(503);
  });
});
