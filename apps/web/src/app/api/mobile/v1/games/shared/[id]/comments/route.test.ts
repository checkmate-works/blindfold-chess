import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { MODERATION_BLOCKED_ERROR } from '@/lib/moderation/blocked-error';
import { OBJECTIONABLE_CONTENT_ERROR } from '@/lib/validations/content';

import { GET, POST } from './route';

vi.mock('@/lib/auth');
vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { createGameComment: { action: 'create_game_comment' } },
}));

// `after()` needs a request scope that a unit test does not have; collect the
// callbacks instead and run them where a test asserts on their effect.
const afterCallbacks: (() => Promise<void>)[] = [];
vi.mock('next/server', async (importActual) => ({
  ...(await importActual<typeof import('next/server')>()),
  after: (callback: () => Promise<void>) => {
    afterCallbacks.push(callback);
  },
}));

const checkGameCommentTextNow = vi.fn();
vi.mock('@/lib/content/check-unchecked-game-comment-texts', () => ({
  checkGameCommentTextNow: (...args: unknown[]) => checkGameCommentTextNow(...args),
}));

const addGameCommentForUser = vi.fn();
const getGameCommentThreadId = vi.fn();
vi.mock('@/lib/games/game-comment-writes', async (importActual) => ({
  // The status mapping is the module's own (tested there); the route uses it as is.
  gameCommentWriteErrorStatus: (
    await importActual<typeof import('@/lib/games/game-comment-writes')>()
  ).gameCommentWriteErrorStatus,
  addGameCommentForUser: (...args: unknown[]) => addGameCommentForUser(...args),
  getGameCommentThreadId: (...args: unknown[]) => getGameCommentThreadId(...args),
}));

const isMobileSharedGameShown = vi.fn();
vi.mock('@/lib/mobile-api/shared-games', () => ({
  isMobileSharedGameShown: (...args: unknown[]) => isMobileSharedGameShown(...args),
}));

const loadMobileGameComments = vi.fn();
const isMobileGameCommentShown = vi.fn();
vi.mock('@/lib/mobile-api/game-comments', () => ({
  loadMobileGameComments: (...args: unknown[]) => loadMobileGameComments(...args),
  isMobileGameCommentShown: (...args: unknown[]) => isMobileGameCommentShown(...args),
}));

const GAME_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const COMMENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PARENT_ID = '11111111-1111-4111-8111-111111111111';
const THREAD_ID = '22222222-2222-4222-8222-222222222222';
const CREATED = new Date('2026-12-20T00:00:00Z');

const post = (body: unknown) =>
  POST(
    new Request(`http://localhost/api/mobile/v1/games/shared/${GAME_ID}/comments`, {
      method: 'POST',
      headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: GAME_ID }) }
  );

const stored = (overrides: Record<string, unknown> = {}) => ({
  ok: true,
  comment: {
    id: COMMENT_ID,
    gameId: GAME_ID,
    ply: 3,
    parentId: null,
    body: 'hello',
    createdAt: CREATED,
    updatedAt: CREATED,
    ...overrides,
  },
});

describe('POST /api/mobile/v1/games/shared/[id]/comments', () => {
  beforeEach(() => {
    afterCallbacks.length = 0;
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    isMobileSharedGameShown.mockReset().mockResolvedValue(true);
    isMobileGameCommentShown.mockReset().mockResolvedValue(true);
    addGameCommentForUser.mockReset().mockResolvedValue(stored());
    getGameCommentThreadId.mockReset();
    checkGameCommentTextNow.mockReset().mockResolvedValue(undefined);
  });

  it("answers 201 with the member's own comment, unchecked, under the comment rate limit", async () => {
    const response = await post({ body: 'hello', ply: 3 });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({
      comment: {
        id: COMMENT_ID,
        ply: 3,
        parentId: null,
        threadId: null,
        body: 'hello',
        createdAt: '2026-12-20T00:00:00.000Z',
        edited: false,
        likeCount: 0,
        liked: false,
        author: null,
        self: true,
        checked: false,
      },
    });
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: { action: 'create_game_comment' },
    });
    expect(addGameCommentForUser).toHaveBeenCalledWith('u1', {
      gameId: GAME_ID,
      ply: 3,
      parentId: undefined,
      body: 'hello',
    });
  });

  it('sends the new comment to the text check once the response is out', async () => {
    await post({ body: 'hello', ply: 3 });

    expect(checkGameCommentTextNow).not.toHaveBeenCalled();
    for (const callback of afterCallbacks.splice(0)) await callback();
    expect(checkGameCommentTextNow).toHaveBeenCalledWith(COMMENT_ID);
  });

  it('files a reply under its thread and does not pass the ply the app sent', async () => {
    addGameCommentForUser.mockResolvedValueOnce(stored({ parentId: PARENT_ID, ply: 7 }));
    getGameCommentThreadId.mockResolvedValueOnce(THREAD_ID);

    const response = await post({ body: 'hello', ply: 2, parentId: PARENT_ID });

    expect(await response.json()).toMatchObject({
      comment: { parentId: PARENT_ID, threadId: THREAD_ID, ply: 7 },
    });
    expect(addGameCommentForUser).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ ply: null, parentId: PARENT_ID })
    );
    expect(getGameCommentThreadId).toHaveBeenCalledWith(PARENT_ID);
    expect(isMobileGameCommentShown).toHaveBeenCalledWith('u1', GAME_ID, PARENT_ID);
  });

  it("answers 404 notFound for a reply to a comment the member's list does not send, writing nothing", async () => {
    isMobileGameCommentShown.mockResolvedValueOnce(false);

    const response = await post({ body: 'hello', parentId: PARENT_ID });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
    expect(isMobileGameCommentShown).toHaveBeenCalledWith('u1', GAME_ID, PARENT_ID);
    expect(addGameCommentForUser).not.toHaveBeenCalled();
  });

  it('does not look up a parent for a top-level comment, nor for a parent id that is not a UUID', async () => {
    await post({ body: 'hello', ply: 3 });
    await post({ body: 'hello', parentId: 'nope' });

    expect(isMobileGameCommentShown).not.toHaveBeenCalled();
    expect(addGameCommentForUser).toHaveBeenLastCalledWith(
      'u1',
      expect.objectContaining({ parentId: 'nope' })
    );
  });

  it('answers 404 notFound for a game the app may not show the member, writing nothing', async () => {
    isMobileSharedGameShown.mockResolvedValueOnce(false);

    const response = await post({ body: 'hello' });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
    expect(isMobileSharedGameShown).toHaveBeenCalledWith('u1', GAME_ID);
    expect(addGameCommentForUser).not.toHaveBeenCalled();
  });

  it.each([
    [OBJECTIONABLE_CONTENT_ERROR, 422, OBJECTIONABLE_CONTENT_ERROR],
    ['invalid_body', 422, 'invalid_body'],
    [TERMS_ACCEPTANCE_REQUIRED_ERROR, 403, TERMS_ACCEPTANCE_REQUIRED_ERROR],
    [MODERATION_BLOCKED_ERROR, 403, MODERATION_BLOCKED_ERROR],
    ['not_found', 404, 'notFound'],
  ])('answers the refusal %s with %i and schedules no check', async (error, status, code) => {
    addGameCommentForUser.mockResolvedValueOnce({ ok: false, error });

    const response = await post({ body: 'hello', parentId: PARENT_ID });
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: code });
    expect(afterCallbacks).toHaveLength(0);
  });

  it('refuses a member without a username with 403 profileRequired', async () => {
    userHasProfile.mockResolvedValueOnce(false);

    const response = await post({ body: 'hello' });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(addGameCommentForUser).not.toHaveBeenCalled();
  });

  it('answers 400 invalid_input for a body that is not a JSON object', async () => {
    const response = await post('[1]');
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_input' });
  });
});

describe('GET /api/mobile/v1/games/shared/[id]/comments', () => {
  const get = () =>
    GET(
      new Request(`http://localhost/api/mobile/v1/games/shared/${GAME_ID}/comments`, {
        headers: { Authorization: 'Bearer t' },
      }),
      { params: Promise.resolve({ id: GAME_ID }) }
    );

  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    loadMobileGameComments.mockReset().mockResolvedValue({ comments: [] });
  });

  it('answers the comments the member may be shown, read for that member', async () => {
    const comments = [{ id: COMMENT_ID, self: false, checked: true }];
    loadMobileGameComments.mockResolvedValue({ comments });

    const response = await get();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ comments });
    expect(loadMobileGameComments).toHaveBeenCalledWith('u1', GAME_ID);
  });

  it('answers 404 notFound for a game the app may not show the member', async () => {
    loadMobileGameComments.mockResolvedValue(undefined);

    const response = await get();

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
  });

  it('answers the guard when the member is signed out, reading nothing', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: new Response(null, { status: 401 }),
    });

    const response = await get();

    expect(response.status).toBe(401);
    expect(loadMobileGameComments).not.toHaveBeenCalled();
  });

  it('refuses a member without a username with 403 profileRequired', async () => {
    userHasProfile.mockResolvedValue(false);

    const response = await get();

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(loadMobileGameComments).not.toHaveBeenCalled();
  });
});
