import { beforeEach, describe, expect, it, vi } from 'vitest';

import { isAnnouncementThreadVisibleTo } from '@/lib/db/announcement-comments';

import { insertPost, insertReply } from '@/app/[locale]/(public)/topics/_lib/insert-topic-post';

import { announcementWritableTopic } from './announcement-comments';
import {
  createMobileTopicComment,
  deleteMobileTopicComment,
  editMobileTopicComment,
  readCommentEditRequest,
  readCommentRequest,
  setMobileTopicCommentLike,
  toCommentRefusal,
} from './topic-comment-write';
import { isMobileTopicCommentShown } from './topic-comments';

vi.mock('@/app/[locale]/(public)/topics/_lib/insert-topic-post', () => ({
  insertPost: vi.fn(),
  insertReply: vi.fn(),
}));
vi.mock('@/lib/db/announcement-comments', () => ({
  ANNOUNCEMENT_COMMENT_TOPIC: 'announcement',
  isAnnouncementThreadVisibleTo: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ getOptionalUser: vi.fn() }));
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { createReply: { action: 'create_reply' } },
  checkRateLimit: vi.fn(),
}));
vi.mock('@/lib/topic-posts/topic-post-writes', () => ({
  TOPIC_POST_LIKE_TARGET: 'topic_post',
  editTopicPostForUser: vi.fn(),
  deleteTopicPostForUser: vi.fn(),
  setTopicPostLikeForUser: vi.fn(),
}));
vi.mock('./topic-comments', () => ({
  loadMobileTopicComments: vi.fn(),
  isMobileTopicCommentShown: vi.fn(),
}));

const { checkRateLimit } = await import('@/lib/security/rate-limit');
const { deleteTopicPostForUser, editTopicPostForUser, setTopicPostLikeForUser } =
  await import('@/lib/topic-posts/topic-post-writes');

/** The announcement `news` as the member `u1` writes to it in Japanese. */
const topic = () => announcementWritableTopic('u1', 'ja', 'news');
const THREAD = { topicType: 'announcement', topicKey: 'news' };

const THREAD_ID = '22222222-2222-4222-8222-222222222222';
const COMMENT_ID = '33333333-3333-4333-8333-333333333333';

describe('readCommentRequest', () => {
  it('reads a top-level comment and a reply', () => {
    expect(readCommentRequest({ body: 'hi' })).toEqual({ body: 'hi' });
    expect(readCommentRequest({ body: 'hi', replyTo: null })).toEqual({ body: 'hi' });
    expect(
      readCommentRequest({ body: 'hi', replyTo: { threadId: THREAD_ID, commentId: COMMENT_ID } })
    ).toEqual({ body: 'hi', replyTo: { threadId: THREAD_ID, commentId: COMMENT_ID } });
  });

  it('reads the spoiler mark, and only a boolean one', () => {
    expect(readCommentRequest({ body: 'hi', spoiler: true })).toEqual({
      body: 'hi',
      spoiler: true,
    });
    expect(readCommentRequest({ body: 'hi', spoiler: 'on' })).toEqual({ body: 'hi' });
    expect(readCommentEditRequest({ body: 'hi', spoiler: false })).toEqual({
      body: 'hi',
      spoiler: false,
    });
  });

  it('refuses anything else', () => {
    expect(readCommentRequest(undefined)).toBeNull();
    expect(readCommentRequest({ body: 3 })).toBeNull();
    expect(readCommentRequest({ body: 'hi', replyTo: 'x' })).toBeNull();
    expect(readCommentRequest({ body: 'hi', replyTo: { threadId: THREAD_ID } })).toBeNull();
    expect(
      readCommentRequest({ body: 'hi', replyTo: { threadId: 'x', commentId: COMMENT_ID } })
    ).toBeNull();
  });
});

describe('toCommentRefusal', () => {
  it('renames the web’s dictionary-key codes for the app', () => {
    expect(toCommentRefusal('moderation.inappropriateContent')).toEqual({
      error: 'inappropriateContent',
      status: 422,
    });
    expect(toCommentRefusal('moderation.termsAcceptanceRequired')).toEqual({
      error: 'termsAcceptanceRequired',
      status: 403,
    });
    expect(toCommentRefusal('moderation.blocked')).toEqual({ error: 'blocked', status: 403 });
    expect(toCommentRefusal('rateLimited')).toEqual({ error: 'rateLimited', status: 429 });
    expect(toCommentRefusal('postNotFound')).toEqual({ error: 'commentNotFound', status: 404 });
  });

  it("answers every way a comment is not the member's to change as the same not found", () => {
    for (const code of [
      'postNotFound',
      'invalidPostId',
      'notFound',
      'unauthorized',
      'alreadyDeleted',
    ]) {
      expect(toCommentRefusal(code)).toEqual({ error: 'commentNotFound', status: 404 });
    }
  });

  it('reads an unknown code as a topic that is gone', () => {
    expect(toCommentRefusal('Invalid announcement')).toEqual({ error: 'notFound', status: 404 });
  });
});

describe('createMobileTopicComment', () => {
  beforeEach(() => {
    vi.mocked(insertPost).mockReset().mockResolvedValue({ ok: true, postId: 'p1' });
    vi.mocked(insertReply).mockReset().mockResolvedValue({ ok: true, replyId: 'r1' });
    vi.mocked(isAnnouncementThreadVisibleTo).mockReset().mockResolvedValue(true);
    vi.mocked(isMobileTopicCommentShown).mockReset().mockResolvedValue(true);
  });

  it('writes a top-level comment as the given author, open to every reply', async () => {
    expect(await createMobileTopicComment('u1', topic(), { body: 'hi' })).toEqual({
      id: 'p1',
    });

    const [params, authorize] = vi.mocked(insertPost).mock.calls[0];
    expect(await authorize()).toEqual({ user: { id: 'u1' } });
    expect(params.topicKey).toBe('news');
    expect(params.emitFeedItem).toBe(false);
    expect(params.formData.get('content')).toBe('hi');
    expect(params.formData.get('replyPermission')).toBe('everyone');
    await params.validateTopic('news');
    expect(isAnnouncementThreadVisibleTo).toHaveBeenCalledWith('news', 'u1');
    expect(insertReply).not.toHaveBeenCalled();
  });

  it('writes a reply under its thread, naming the comment answered', async () => {
    expect(
      await createMobileTopicComment('u1', topic(), {
        body: 'agreed',
        replyTo: { threadId: THREAD_ID, commentId: COMMENT_ID },
      })
    ).toEqual({ id: 'r1' });

    const [params, authorize] = vi.mocked(insertReply).mock.calls[0];
    expect(await authorize()).toEqual({ user: { id: 'u1' } });
    expect(params.postId).toBe(THREAD_ID);
    expect(params.topicKey).toBe('news');
    expect(params.formData.get('replyToId')).toBe(COMMENT_ID);
    expect(params.formData.get('content')).toBe('agreed');
    expect(insertPost).not.toHaveBeenCalled();
  });

  it('stores the spoiler mark of a comment and of a reply where the topic has such comments', async () => {
    const puzzle = () => ({ ...topic(), hasSpoilers: true as const });
    const replyTo = { threadId: THREAD_ID, commentId: COMMENT_ID };
    await createMobileTopicComment('u1', puzzle(), { body: 'Qh7#', spoiler: true });
    await createMobileTopicComment('u1', puzzle(), { body: 'nice' });
    await createMobileTopicComment('u1', puzzle(), { body: 'Qh7#', spoiler: true, replyTo });

    expect(vi.mocked(insertPost).mock.calls.map(([params]) => params.isSpoiler)).toEqual([
      true,
      false,
    ]);
    expect(vi.mocked(insertReply).mock.calls[0][0].isSpoiler).toBe(true);
  });

  it('ignores the spoiler mark under any other topic', async () => {
    await createMobileTopicComment('u1', topic(), { body: 'hi', spoiler: true });

    expect(vi.mocked(insertPost).mock.calls[0][0].isSpoiler).toBeUndefined();
  });

  describe("in one post's thread", () => {
    const POST_ID = '11111111-1111-4111-8111-111111111111';
    const thread = () => ({ ...topic(), threadRootId: POST_ID });

    beforeEach(() => {
      vi.mocked(checkRateLimit)
        .mockReset()
        .mockResolvedValue({ success: true } as never);
    });

    it('writes a comment with no target as a reply to the post, charged as a reply', async () => {
      expect(await createMobileTopicComment('u1', thread(), { body: 'hi' })).toEqual({ id: 'r1' });

      expect(checkRateLimit).toHaveBeenCalledWith('u1', { action: 'create_reply' });
      const [params] = vi.mocked(insertReply).mock.calls[0];
      expect(params.postId).toBe(POST_ID);
      expect(params.formData.get('replyToId')).toBeNull();
      expect(insertPost).not.toHaveBeenCalled();
    });

    it('writes nothing once the reply limit is spent', async () => {
      vi.mocked(checkRateLimit).mockResolvedValue({ error: 'rateLimited' } as never);

      expect(await createMobileTopicComment('u1', thread(), { body: 'hi' })).toEqual({
        error: 'rateLimited',
        status: 429,
      });
      expect(insertReply).not.toHaveBeenCalled();
    });

    it("answers a reply under the post, whatever the app's thread of it is", async () => {
      await createMobileTopicComment('u1', thread(), {
        body: 'agreed',
        replyTo: { threadId: THREAD_ID, commentId: COMMENT_ID },
      });

      expect(isMobileTopicCommentShown).toHaveBeenCalledWith(
        'u1',
        { ...THREAD, threadRootId: POST_ID },
        COMMENT_ID
      );
      const [params] = vi.mocked(insertReply).mock.calls[0];
      expect(params.postId).toBe(POST_ID);
      expect(params.formData.get('replyToId')).toBe(COMMENT_ID);
      expect(checkRateLimit).not.toHaveBeenCalled();
    });
  });

  it('hands a refusal back renamed', async () => {
    vi.mocked(insertPost).mockResolvedValue({ error: 'contentTooLong' });

    expect(await createMobileTopicComment('u1', topic(), { body: 'x' })).toEqual({
      error: 'contentTooLong',
      status: 422,
    });
  });

  it('refuses a reply to a comment the app does not show the writer, writing nothing', async () => {
    vi.mocked(isMobileTopicCommentShown).mockResolvedValue(false);

    expect(
      await createMobileTopicComment('u1', topic(), {
        body: 'agreed',
        replyTo: { threadId: THREAD_ID, commentId: COMMENT_ID },
      })
    ).toEqual({ error: 'commentNotFound', status: 404 });
    expect(isMobileTopicCommentShown).toHaveBeenCalledWith('u1', THREAD, COMMENT_ID);
    expect(insertReply).not.toHaveBeenCalled();
  });
});

describe('readCommentEditRequest', () => {
  it('reads the new text and refuses anything else', () => {
    expect(readCommentEditRequest({ body: 'new' })).toEqual({ body: 'new' });
    expect(readCommentEditRequest({ body: 1 })).toBeNull();
    expect(readCommentEditRequest(null)).toBeNull();
  });
});

describe('editMobileTopicComment', () => {
  beforeEach(() => {
    vi.mocked(editTopicPostForUser).mockReset().mockResolvedValue({
      success: true,
      content: 'new',
      isSpoiler: false,
      updatedAt: new Date(),
    });
  });

  it("edits the member's own comment within the topic, leaving the spoiler flag alone", async () => {
    expect(await editMobileTopicComment('u1', THREAD, COMMENT_ID, { body: 'new' })).toEqual({
      success: true,
    });
    expect(editTopicPostForUser).toHaveBeenCalledWith('u1', COMMENT_ID, { content: 'new' }, THREAD);
  });

  it('hands on the spoiler mark an edit carries', async () => {
    await editMobileTopicComment('u1', THREAD, COMMENT_ID, { body: 'new', spoiler: false });
    expect(editTopicPostForUser).toHaveBeenCalledWith(
      'u1',
      COMMENT_ID,
      { content: 'new', isSpoilerChecked: false },
      THREAD
    );
  });

  it("answers someone else's comment, a deleted one and a missing one alike", async () => {
    for (const error of ['unauthorized', 'alreadyDeleted', 'notFound']) {
      vi.mocked(editTopicPostForUser).mockResolvedValue({ error });
      expect(await editMobileTopicComment('u1', THREAD, COMMENT_ID, { body: 'new' })).toEqual({
        error: 'commentNotFound',
        status: 404,
      });
    }
  });

  it('does not look up an id that is not a UUID', async () => {
    expect(await editMobileTopicComment('u1', THREAD, 'nope', { body: 'new' })).toEqual({
      error: 'commentNotFound',
      status: 404,
    });
    expect(editTopicPostForUser).not.toHaveBeenCalled();
  });
});

describe('deleteMobileTopicComment', () => {
  it("deletes the member's own comment within the topic", async () => {
    vi.mocked(deleteTopicPostForUser).mockReset().mockResolvedValue({ success: true });

    expect(await deleteMobileTopicComment('u1', THREAD, COMMENT_ID)).toEqual({ success: true });
    expect(deleteTopicPostForUser).toHaveBeenCalledWith('u1', COMMENT_ID, THREAD);
  });

  it("answers someone else's comment as not found", async () => {
    vi.mocked(deleteTopicPostForUser).mockReset().mockResolvedValue({ error: 'unauthorized' });

    expect(await deleteMobileTopicComment('u1', THREAD, COMMENT_ID)).toEqual({
      error: 'commentNotFound',
      status: 404,
    });
  });
});

describe('setMobileTopicCommentLike', () => {
  beforeEach(() => {
    vi.mocked(isMobileTopicCommentShown).mockReset().mockResolvedValue(true);
    vi.mocked(setTopicPostLikeForUser).mockReset().mockResolvedValue({ liked: true, likeCount: 2 });
  });

  it('likes a comment the app shows the member', async () => {
    expect(await setMobileTopicCommentLike('u1', THREAD, COMMENT_ID, true)).toEqual({
      liked: true,
      likeCount: 2,
    });
    expect(setTopicPostLikeForUser).toHaveBeenCalledWith('u1', COMMENT_ID, THREAD, true);
  });

  it('does not like a comment the app does not show the member', async () => {
    vi.mocked(isMobileTopicCommentShown).mockResolvedValue(false);

    expect(await setMobileTopicCommentLike('u1', THREAD, COMMENT_ID, true)).toEqual({
      error: 'notFound',
    });
    expect(setTopicPostLikeForUser).not.toHaveBeenCalled();
  });
});
