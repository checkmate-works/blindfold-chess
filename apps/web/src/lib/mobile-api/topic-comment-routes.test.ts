import { NextResponse } from 'next/server';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

import { topicCommentLikeRoutes, topicCommentRoutes } from './topic-comment-routes';
import {
  type MobileWritableTopic,
  deleteMobileTopicComment,
  editMobileTopicComment,
  setMobileTopicCommentLike,
} from './topic-comment-write';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/auth');
vi.mock('./topic-comments', () => ({
  loadMobileTopicComments: vi.fn(),
  isMobileTopicCommentShown: vi.fn(),
}));
vi.mock('./topic-comment-write', async (importActual) => ({
  ...(await importActual<typeof import('./topic-comment-write')>()),
  editMobileTopicComment: vi.fn(),
  deleteMobileTopicComment: vi.fn(),
  setMobileTopicCommentLike: vi.fn(),
}));

const COMMENT_ID = '33333333-3333-4333-8333-333333333333';
const THREAD = { topicType: 'chunk', topicKey: 'k1' };
const TOPIC = { ...THREAD, replyPermission: 'everyone' } as MobileWritableTopic;

type Params = { key: string; commentId: string };
const resolve =
  vi.fn<
    (request: Request, params: Params, viewerId: string) => Promise<MobileWritableTopic | null>
  >();
const context = { params: Promise.resolve({ key: 'k1', commentId: COMMENT_ID }) };
const request = (method: string, body?: unknown) =>
  new Request('https://example.test/api/mobile/v1/x', {
    method,
    headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const comment = topicCommentRoutes('x/[commentId]', resolve);
const like = topicCommentLikeRoutes('x/[commentId]/like', resolve);

beforeEach(() => {
  authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
  userHasProfile.mockReset().mockResolvedValue(true);
  resolve.mockReset().mockResolvedValue(TOPIC);
  vi.mocked(editMobileTopicComment).mockReset().mockResolvedValue({ success: true });
  vi.mocked(deleteMobileTopicComment).mockReset().mockResolvedValue({ success: true });
  vi.mocked(setMobileTopicCommentLike).mockReset().mockResolvedValue({ liked: true, likeCount: 1 });
});

describe('PATCH …/comments/[commentId]', () => {
  it("edits the member's comment in the resolved topic, charged the web's edit limit", async () => {
    const response = await comment.PATCH(request('PATCH', { body: 'new' }), context);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: RATE_LIMITS.editPost,
    });
    expect(resolve).toHaveBeenCalledWith(expect.any(Request), await context.params, 'u1');
    expect(editMobileTopicComment).toHaveBeenCalledWith('u1', THREAD, COMMENT_ID, { body: 'new' });
  });

  it('answers 400 invalidInput to a body without text, writing nothing', async () => {
    const response = await comment.PATCH(request('PATCH', { text: 'new' }), context);

    expect(response.status).toBe(400);
    expect(editMobileTopicComment).not.toHaveBeenCalled();
  });

  it('answers 404 notFound for a topic the app does not show the member', async () => {
    resolve.mockResolvedValue(null);

    const response = await comment.PATCH(request('PATCH', { body: 'new' }), context);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
    expect(editMobileTopicComment).not.toHaveBeenCalled();
  });

  it('sends a refusal with its code and status', async () => {
    vi.mocked(editMobileTopicComment).mockResolvedValue({ error: 'commentNotFound', status: 404 });

    const response = await comment.PATCH(request('PATCH', { body: 'new' }), context);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'commentNotFound' });
  });

  it('answers 403 profileRequired to a member with no username, writing nothing', async () => {
    userHasProfile.mockResolvedValue(false);

    const response = await comment.PATCH(request('PATCH', { body: 'new' }), context);

    expect(response.status).toBe(403);
    expect(editMobileTopicComment).not.toHaveBeenCalled();
  });
});

describe('DELETE …/comments/[commentId]', () => {
  it("deletes the member's comment in the resolved topic, charged the web's delete limit", async () => {
    const response = await comment.DELETE(request('DELETE'), context);

    expect(response.status).toBe(200);
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: RATE_LIMITS.deletePost,
    });
    expect(deleteMobileTopicComment).toHaveBeenCalledWith('u1', THREAD, COMMENT_ID);
  });

  it('answers a signed-out request 401, deleting nothing', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
    });

    const response = await comment.DELETE(request('DELETE'), context);

    expect(response.status).toBe(401);
    expect(deleteMobileTopicComment).not.toHaveBeenCalled();
  });
});

describe('POST and DELETE …/comments/[commentId]/like', () => {
  it('sets and clears the like, each naming the state it wants', async () => {
    const response = await like.POST(request('POST'), context);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ liked: true, likeCount: 1 });
    expect(setMobileTopicCommentLike).toHaveBeenLastCalledWith('u1', THREAD, COMMENT_ID, true);
    expect(authorizeMobileRequest).toHaveBeenLastCalledWith(expect.any(Request), {
      rateLimit: RATE_LIMITS.toggleLike,
    });

    await like.DELETE(request('DELETE'), context);
    expect(setMobileTopicCommentLike).toHaveBeenLastCalledWith('u1', THREAD, COMMENT_ID, false);
  });

  it('answers 404 for a comment the app does not show the member', async () => {
    vi.mocked(setMobileTopicCommentLike).mockResolvedValue({ error: 'notFound' });

    const response = await like.POST(request('POST'), context);

    expect(response.status).toBe(404);
  });

  it('answers 403 when a block refuses the like', async () => {
    vi.mocked(setMobileTopicCommentLike).mockResolvedValue({ error: 'moderation.blocked' });

    const response = await like.POST(request('POST'), context);

    expect(response.status).toBe(403);
  });
});
