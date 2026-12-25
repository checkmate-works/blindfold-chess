import { NextResponse } from 'next/server';

import type { MobileAnnouncementCommentsResponse } from '@blindfold-chess/features/mobile-api';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { createMobileTopicComment } from '@/lib/mobile-api/topic-comment-write';
import { loadMobileTopicComments } from '@/lib/mobile-api/topic-comments';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

import { GET, POST } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/mobile-api/topic-comments', () => ({
  loadMobileTopicComments: vi.fn(),
  isMobileTopicCommentShown: vi.fn(),
}));
vi.mock('@/lib/mobile-api/topic-comment-write', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/mobile-api/topic-comment-write')>()),
  createMobileTopicComment: vi.fn(),
}));
vi.mock('@/lib/db/announcement-comments', () => ({
  ANNOUNCEMENT_COMMENT_TOPIC: 'announcement',
  isAnnouncementThreadVisibleTo: vi.fn(),
}));

vi.mock('@/lib/auth');

const getMobileAnnouncementVariantId = vi.fn();
vi.mock('@/lib/mobile-api/announcements', () => ({
  mobileAnnouncementLocale: (value: string | null) => value ?? 'en',
  getMobileAnnouncementVariantId: (...args: unknown[]) => getMobileAnnouncementVariantId(...args),
}));

const SLUG = 'coin-retirement';
const THREAD = { topicType: 'announcement', topicKey: SLUG };
/** The announcement as the route hands it to the write: the web's own parameters. */
const WRITABLE = expect.objectContaining({
  ...THREAD,
  locale: 'ja',
  topicIdentifier: SLUG,
  replyPermission: 'everyone',
  emitFeedItem: false,
});
const VARIANT_ID = '11111111-1111-4111-8111-111111111111';
const params = { params: Promise.resolve({ slug: SLUG }) };
const request = () =>
  new Request(`https://example.test/api/mobile/v1/announcements/${SLUG}/comments?locale=ja`, {
    headers: { Authorization: 'Bearer token' },
  });

const RESPONSE: MobileAnnouncementCommentsResponse = {
  comments: [
    {
      id: 'c1',
      threadId: null,
      body: 'Nice change',
      createdAt: '2026-12-01T00:00:00.000Z',
      edited: false,
      author: { userId: 'a1', username: 'author', displayName: null, avatarUrl: null },
      self: false,
    },
  ],
};

describe('GET /api/mobile/v1/announcements/[slug]/comments', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    getMobileAnnouncementVariantId.mockReset().mockResolvedValue(VARIANT_ID);
    vi.mocked(loadMobileTopicComments).mockReset().mockResolvedValue(RESPONSE);
  });

  it('answers the comments loaded for the signed-in member', async () => {
    const response = await GET(request(), params);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(RESPONSE);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(getMobileAnnouncementVariantId).toHaveBeenCalledWith(SLUG, 'ja');
    expect(loadMobileTopicComments).toHaveBeenCalledWith('u1', THREAD);
  });

  it('answers 401 to a signed-out request, reading nothing', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
    });

    const response = await GET(request(), params);

    expect(response.status).toBe(401);
    expect(userHasProfile).not.toHaveBeenCalled();
    expect(loadMobileTopicComments).not.toHaveBeenCalled();
  });

  it('passes a suspended member’s 403 through untouched', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'banned' }, { status: 403 }),
    });

    const response = await GET(request(), params);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'banned' });
    expect(loadMobileTopicComments).not.toHaveBeenCalled();
  });

  it('answers 403 profileRequired to a member with no username', async () => {
    userHasProfile.mockResolvedValue(false);

    const response = await GET(request(), params);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(userHasProfile).toHaveBeenCalledWith('u1');
    expect(loadMobileTopicComments).not.toHaveBeenCalled();
  });

  it('answers 404 notFound for a slug the app does not show', async () => {
    getMobileAnnouncementVariantId.mockResolvedValue(null);

    const response = await GET(request(), params);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
    expect(loadMobileTopicComments).not.toHaveBeenCalled();
  });

  it("answers 503 rather than comments when the viewer's blocks cannot be applied", async () => {
    vi.mocked(loadMobileTopicComments).mockRejectedValue(new Error('blocks failed'));

    const response = await GET(request(), params);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'temporarilyUnavailable' });
  });
});

const THREAD_ID = '22222222-2222-4222-8222-222222222222';
const COMMENT_ID = '33333333-3333-4333-8333-333333333333';
const post = (body: unknown) =>
  new Request(`https://example.test/api/mobile/v1/announcements/${SLUG}/comments?locale=ja`, {
    method: 'POST',
    headers: { Authorization: 'Bearer token', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('POST /api/mobile/v1/announcements/[slug]/comments', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    getMobileAnnouncementVariantId.mockReset().mockResolvedValue(VARIANT_ID);
    vi.mocked(createMobileTopicComment).mockReset().mockResolvedValue({ id: 'new-id' });
  });

  it('answers 201 with the new comment’s id', async () => {
    const response = await POST(post({ body: 'Thanks!' }), params);

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: 'new-id' });
    expect(createMobileTopicComment).toHaveBeenCalledWith('u1', WRITABLE, {
      body: 'Thanks!',
    });
  });

  it('charges a reply the reply rate limit with the sign-in, and a comment none there', async () => {
    await POST(
      post({ body: 'Agreed', replyTo: { threadId: THREAD_ID, commentId: COMMENT_ID } }),
      params
    );
    expect(authorizeMobileRequest).toHaveBeenLastCalledWith(expect.any(Request), {
      rateLimit: RATE_LIMITS.createReply,
    });
    expect(createMobileTopicComment).toHaveBeenLastCalledWith('u1', WRITABLE, {
      body: 'Agreed',
      replyTo: { threadId: THREAD_ID, commentId: COMMENT_ID },
    });

    await POST(post({ body: 'Thanks!' }), params);
    expect(authorizeMobileRequest).toHaveBeenLastCalledWith(expect.any(Request), {});
  });

  it('answers 400 invalidInput to a body of the wrong shape, writing nothing', async () => {
    const response = await POST(post({ body: 'x', replyTo: { threadId: 'nope' } }), params);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalidInput' });
    expect(createMobileTopicComment).not.toHaveBeenCalled();
  });

  it('answers 403 profileRequired to a member with no username, writing nothing', async () => {
    userHasProfile.mockResolvedValue(false);

    const response = await POST(post({ body: 'Thanks!' }), params);

    expect(response.status).toBe(403);
    expect(createMobileTopicComment).not.toHaveBeenCalled();
  });

  it('answers 404 notFound for an announcement the app does not show', async () => {
    getMobileAnnouncementVariantId.mockResolvedValue(null);

    const response = await POST(post({ body: 'Thanks!' }), params);

    expect(response.status).toBe(404);
    expect(createMobileTopicComment).not.toHaveBeenCalled();
  });

  it('sends a refusal with its code and status', async () => {
    vi.mocked(createMobileTopicComment).mockResolvedValue({
      error: 'inappropriateContent',
      status: 422,
    });

    const response = await POST(post({ body: 'Thanks!' }), params);

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'inappropriateContent' });
  });
});
