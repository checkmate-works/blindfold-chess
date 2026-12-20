import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { MODERATION_BLOCKED_ERROR } from '@/lib/moderation/blocked-error';

import { DELETE, POST } from './route';

vi.mock('@/lib/mobile-api/auth');

const userHasProfile = vi.fn();
vi.mock('@/lib/auth', () => ({
  userHasProfile: (...args: unknown[]) => userHasProfile(...args),
}));
vi.mock('@/lib/security/rate-limit', () => ({ RATE_LIMITS: { toggleLike: { action: 'like' } } }));

const setGameCommentLikeForUser = vi.fn();
vi.mock('@/lib/games/game-comment-writes', () => ({
  setGameCommentLikeForUser: (...args: unknown[]) => setGameCommentLikeForUser(...args),
}));

const isMobileGameCommentShown = vi.fn();
vi.mock('@/lib/mobile-api/game-comments', () => ({
  isMobileGameCommentShown: (...args: unknown[]) => isMobileGameCommentShown(...args),
}));

const GAME_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const COMMENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const context = { params: Promise.resolve({ id: GAME_ID, commentId: COMMENT_ID }) };
const request = (method: string) =>
  new Request(
    `http://localhost/api/mobile/v1/games/shared/${GAME_ID}/comments/${COMMENT_ID}/like`,
    { method, headers: { Authorization: 'Bearer t' } }
  );

describe('/api/mobile/v1/games/shared/[id]/comments/[commentId]/like', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    setGameCommentLikeForUser.mockReset().mockResolvedValue({ liked: true, likeCount: 4 });
    isMobileGameCommentShown.mockReset().mockResolvedValue(true);
  });

  it.each([
    ['POST', POST],
    ['DELETE', DELETE],
  ])(
    'answers %s on a comment the comment list would not send with 404, writing nothing',
    async (method, handler) => {
      isMobileGameCommentShown.mockResolvedValueOnce(false);

      const response = await handler(request(method), context);

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'notFound' });
      expect(isMobileGameCommentShown).toHaveBeenCalledWith('u1', GAME_ID, COMMENT_ID);
      expect(setGameCommentLikeForUser).not.toHaveBeenCalled();
    }
  );

  it('likes with POST under the like rate limit and answers the state', async () => {
    const response = await POST(request('POST'), context);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ liked: true, likeCount: 4 });
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: { action: 'like' },
    });
    expect(setGameCommentLikeForUser).toHaveBeenCalledWith('u1', GAME_ID, COMMENT_ID, true);
  });

  it('unlikes with DELETE', async () => {
    setGameCommentLikeForUser.mockResolvedValueOnce({ liked: false, likeCount: 3 });

    const response = await DELETE(request('DELETE'), context);
    expect(await response.json()).toEqual({ liked: false, likeCount: 3 });
    expect(setGameCommentLikeForUser).toHaveBeenCalledWith('u1', GAME_ID, COMMENT_ID, false);
  });

  it('answers 404 notFound for a comment that cannot be liked', async () => {
    setGameCommentLikeForUser.mockResolvedValueOnce({ error: 'notFound' });

    const response = await POST(request('POST'), context);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
  });

  it('answers a refused like (a block) with 403', async () => {
    setGameCommentLikeForUser.mockResolvedValueOnce({ error: MODERATION_BLOCKED_ERROR });

    const response = await POST(request('POST'), context);
    expect(response.status).toBe(403);
  });

  it('refuses a member without a username with 403 profileRequired', async () => {
    userHasProfile.mockResolvedValueOnce(false);

    const response = await POST(request('POST'), context);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(setGameCommentLikeForUser).not.toHaveBeenCalled();
  });
});
