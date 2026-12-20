import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { OBJECTIONABLE_CONTENT_ERROR } from '@/lib/validations/content';

import { DELETE, PATCH } from './route';

vi.mock('@/lib/auth');
vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: {
    createGameComment: { action: 'create_game_comment' },
    editGameComment: { action: 'edit_game_comment' },
  },
}));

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

const editGameCommentForUser = vi.fn();
const deleteGameCommentForUser = vi.fn();
vi.mock('@/lib/games/game-comment-writes', async (importActual) => ({
  gameCommentWriteErrorStatus: (
    await importActual<typeof import('@/lib/games/game-comment-writes')>()
  ).gameCommentWriteErrorStatus,
  editGameCommentForUser: (...args: unknown[]) => editGameCommentForUser(...args),
  deleteGameCommentForUser: (...args: unknown[]) => deleteGameCommentForUser(...args),
}));

const GAME_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const COMMENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const context = (commentId = COMMENT_ID) => ({
  params: Promise.resolve({ id: GAME_ID, commentId }),
});
const request = (method: string, body?: unknown) =>
  new Request(`http://localhost/api/mobile/v1/games/shared/${GAME_ID}/comments/${COMMENT_ID}`, {
    method,
    headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeEach(() => {
  afterCallbacks.length = 0;
  authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
  userHasProfile.mockReset().mockResolvedValue(true);
  editGameCommentForUser.mockReset().mockResolvedValue({ ok: true, updatedAt: new Date() });
  deleteGameCommentForUser.mockReset().mockResolvedValue({ ok: true });
  checkGameCommentTextNow.mockReset().mockResolvedValue(undefined);
});

describe('PATCH /api/mobile/v1/games/shared/[id]/comments/[commentId]', () => {
  it("edits the member's comment on that game under the edit rate limit", async () => {
    const response = await PATCH(request('PATCH', { body: 'better' }), context());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: { action: 'edit_game_comment' },
    });
    expect(editGameCommentForUser).toHaveBeenCalledWith('u1', COMMENT_ID, 'better', {
      gameId: GAME_ID,
    });
  });

  it('sends the edited comment to the text check once the response is out', async () => {
    await PATCH(request('PATCH', { body: 'better' }), context());

    for (const callback of afterCallbacks.splice(0)) await callback();
    expect(checkGameCommentTextNow).toHaveBeenCalledWith(COMMENT_ID);
  });

  it.each([
    ['forbidden', 404, 'notFound'],
    ['not_found', 404, 'notFound'],
    [TERMS_ACCEPTANCE_REQUIRED_ERROR, 403, TERMS_ACCEPTANCE_REQUIRED_ERROR],
    [OBJECTIONABLE_CONTENT_ERROR, 422, OBJECTIONABLE_CONTENT_ERROR],
  ])('answers the refusal %s with %i and schedules no check', async (error, status, code) => {
    editGameCommentForUser.mockResolvedValueOnce({ ok: false, error });

    const response = await PATCH(request('PATCH', { body: 'x' }), context());
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: code });
    expect(afterCallbacks).toHaveLength(0);
  });

  it('answers 404 notFound for a comment id that is not a UUID', async () => {
    const response = await PATCH(request('PATCH', { body: 'x' }), context('nope'));
    expect(response.status).toBe(404);
    expect(editGameCommentForUser).not.toHaveBeenCalled();
  });

  it('answers 400 invalid_input for a body that is not a JSON object', async () => {
    const response = await PATCH(request('PATCH', 'text'), context());
    expect(response.status).toBe(400);
  });
});

describe('DELETE /api/mobile/v1/games/shared/[id]/comments/[commentId]', () => {
  it("deletes the member's comment on that game", async () => {
    const response = await DELETE(request('DELETE'), context());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(deleteGameCommentForUser).toHaveBeenCalledWith('u1', COMMENT_ID, { gameId: GAME_ID });
    expect(afterCallbacks).toHaveLength(0);
  });

  it("answers 404 notFound for someone else's comment", async () => {
    deleteGameCommentForUser.mockResolvedValueOnce({ ok: false, error: 'forbidden' });

    const response = await DELETE(request('DELETE'), context());
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
  });

  it('refuses a member without a username with 403 profileRequired', async () => {
    userHasProfile.mockResolvedValueOnce(false);

    const response = await DELETE(request('DELETE'), context());
    expect(response.status).toBe(403);
    expect(deleteGameCommentForUser).not.toHaveBeenCalled();
  });
});
