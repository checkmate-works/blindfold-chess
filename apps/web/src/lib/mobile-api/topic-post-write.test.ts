import { beforeEach, describe, expect, it, vi } from 'vitest';

import { insertPost } from '@/app/[locale]/(public)/topics/_lib/insert-topic-post';

import {
  createMobileTopicPost,
  readTopicPostRequest,
  setMobileTopicPostLike,
  topicPostThread,
} from './topic-post-write';
import { isMobileTopicPostShown } from './topic-posts';

vi.mock('@/app/[locale]/(public)/topics/_lib/insert-topic-post', () => ({
  insertPost: vi.fn(),
  insertReply: vi.fn(),
}));
vi.mock('@/app/[locale]/(public)/topics/openings/_lib/wrapper-config', () => ({
  OPENING_TOPIC: { topicType: 'opening', urlSegment: 'openings', validateTopic: () => true },
}));
vi.mock('@/app/[locale]/(public)/topics/openings/_lib/opening-post-input', () => ({
  validateOpeningPostContent: vi.fn(() => ({ content: '' })),
  insertOpeningPostRatings: vi.fn(),
}));
vi.mock('@/lib/topic-posts/topic-post-writes', () => ({
  setTopicPostLikeForUser: vi.fn(),
}));
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { createPost: { action: 'create_post' }, createReply: { action: 'create_reply' } },
  createOpeningPostRateLimit: (slug: string) => ({ action: `create_opening_post:${slug}` }),
  checkRateLimit: vi.fn(),
}));
vi.mock('./topic-posts', () => ({ isMobileTopicPostShown: vi.fn() }));
vi.mock('./topic-comments', () => ({ isMobileTopicCommentShown: vi.fn() }));

const { setTopicPostLikeForUser } = await import('@/lib/topic-posts/topic-post-writes');
const { insertOpeningPostRatings, validateOpeningPostContent } =
  await import('@/app/[locale]/(public)/topics/openings/_lib/opening-post-input');

const SQUARE = { kind: 'squares', topicType: 'square', topicKey: 'e4' } as const;
const OPENING = { kind: 'openings', topicType: 'opening', topicKey: 'sicilian-defense' } as const;
const POST_ID = '11111111-1111-4111-8111-111111111111';

describe('readTopicPostRequest', () => {
  it('reads the text, who may reply, and a rating', () => {
    expect(readTopicPostRequest({ body: 'hi', replyPermission: 'followers' })).toEqual({
      body: 'hi',
      replyPermission: 'followers',
    });
    expect(
      readTopicPostRequest({ body: '', replyPermission: 'everyone', rating: { preference: 5 } })
    ).toEqual({
      body: '',
      replyPermission: 'everyone',
      rating: { preference: 5, proficiency: null },
    });
  });

  it('refuses anything else', () => {
    expect(readTopicPostRequest(null)).toBeNull();
    expect(readTopicPostRequest({ body: 'hi' })).toBeNull();
    expect(readTopicPostRequest({ body: 'hi', replyPermission: 'friends' })).toBeNull();
    expect(readTopicPostRequest({ body: 3, replyPermission: 'everyone' })).toBeNull();
    for (const preference of [0, 6, 2.5, '3']) {
      expect(
        readTopicPostRequest({ body: 'hi', replyPermission: 'everyone', rating: { preference } })
      ).toBeNull();
    }
  });
});

describe('createMobileTopicPost', () => {
  beforeEach(() => {
    vi.mocked(insertPost).mockReset().mockResolvedValue({ ok: true, postId: 'p1' });
  });

  it("writes a square's post as the given author with the web's parameters", async () => {
    expect(
      await createMobileTopicPost('u1', SQUARE, 'ja', { body: 'hi', replyPermission: 'nobody' })
    ).toEqual({ id: 'p1' });

    const [params, authorize] = vi.mocked(insertPost).mock.calls[0];
    expect(await authorize()).toEqual({ user: { id: 'u1' } });
    expect(params).toMatchObject({
      locale: 'ja',
      topicType: 'square',
      topicKey: 'e4',
      topicIdentifier: 'e4',
      urlSegment: 'squares',
      rateLimit: { action: 'create_post' },
    });
    expect(params.emitFeedItem).toBeUndefined();
    expect(params.formData.get('content')).toBe('hi');
    expect(params.formData.get('replyPermission')).toBe('nobody');
  });

  it('never stores a rating for a square', async () => {
    await createMobileTopicPost('u1', SQUARE, 'en', {
      body: 'hi',
      replyPermission: 'everyone',
      rating: { preference: 4 },
    });

    const [params] = vi.mocked(insertPost).mock.calls[0];
    expect(params.formData.get('preferenceRating')).toBeNull();
    expect(params.afterInsert).toBeUndefined();
  });

  it("writes an opening's post with its own content rule, limit and rating rows", async () => {
    await createMobileTopicPost('u1', OPENING, 'en', {
      body: '',
      replyPermission: 'everyone',
      rating: { preference: 4, proficiency: null },
    });

    const [params] = vi.mocked(insertPost).mock.calls[0];
    expect(params.rateLimit).toEqual({ action: 'create_opening_post:sicilian-defense' });
    expect(params.formData.get('preferenceRating')).toBe('4');
    expect(params.formData.get('proficiencyRating')).toBeNull();
    params.validateContent(params.formData);
    expect(validateOpeningPostContent).toHaveBeenCalledWith(params.formData, 'attachment');
    await params.afterInsert?.('tx' as never, 'p1');
    expect(insertOpeningPostRatings).toHaveBeenCalledWith('tx', 'p1', params.formData);
  });

  it.each([
    ['contentOrRatingRequired', { error: 'contentOrRatingRequired', status: 422 }],
    ['invalidReplyPermission', { error: 'invalidInput', status: 400 }],
    ['moderation.inappropriateContent', { error: 'inappropriateContent', status: 422 }],
    ['rateLimited', { error: 'rateLimited', status: 429 }],
    ['invalidOpening', { error: 'notFound', status: 404 }],
  ])('hands the refusal %s back as the app reads it', async (error, refusal) => {
    vi.mocked(insertPost).mockResolvedValue({ error });

    expect(
      await createMobileTopicPost('u1', OPENING, 'en', { body: 'x', replyPermission: 'everyone' })
    ).toEqual(refusal);
  });
});

describe('topicPostThread', () => {
  it("names the post's thread in its topic", () => {
    expect(topicPostThread(SQUARE, 'en', POST_ID)).toMatchObject({
      topicType: 'square',
      topicKey: 'e4',
      threadRootId: POST_ID,
    });
  });
});

describe('setMobileTopicPostLike', () => {
  beforeEach(() => {
    vi.mocked(isMobileTopicPostShown).mockReset().mockResolvedValue(true);
    vi.mocked(setTopicPostLikeForUser).mockReset().mockResolvedValue({ liked: true, likeCount: 2 });
  });

  it('likes a post its page shows the member', async () => {
    expect(await setMobileTopicPostLike('u1', SQUARE, POST_ID, true)).toEqual({
      liked: true,
      likeCount: 2,
    });
    expect(setTopicPostLikeForUser).toHaveBeenCalledWith('u1', POST_ID, SQUARE, true);
  });

  it('answers not found for a post the app does not show them, writing nothing', async () => {
    vi.mocked(isMobileTopicPostShown).mockResolvedValue(false);

    expect(await setMobileTopicPostLike('u1', SQUARE, POST_ID, true)).toEqual({
      error: 'notFound',
    });
    expect(setTopicPostLikeForUser).not.toHaveBeenCalled();
  });
});
