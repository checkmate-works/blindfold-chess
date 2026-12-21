import { beforeEach, describe, expect, it, vi } from 'vitest';

import { isAnnouncementThreadVisibleTo } from '@/lib/db/announcement-comments';

import { insertPost, insertReply } from '@/app/[locale]/(public)/topics/_lib/insert-topic-post';

import {
  createMobileAnnouncementComment,
  readCommentRequest,
  toCommentRefusal,
} from './announcement-comment-write';

vi.mock('@/app/[locale]/(public)/topics/_lib/insert-topic-post', () => ({
  insertPost: vi.fn(),
  insertReply: vi.fn(),
}));
vi.mock('@/lib/db/announcement-comments', () => ({
  ANNOUNCEMENT_COMMENT_TOPIC: 'announcement',
  isAnnouncementThreadVisibleTo: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ getOptionalUser: vi.fn() }));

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

  it('reads an unknown code as an announcement that is gone', () => {
    expect(toCommentRefusal('Invalid announcement')).toEqual({ error: 'notFound', status: 404 });
  });
});

describe('createMobileAnnouncementComment', () => {
  beforeEach(() => {
    vi.mocked(insertPost).mockReset().mockResolvedValue({ ok: true, postId: 'p1' });
    vi.mocked(insertReply).mockReset().mockResolvedValue({ ok: true, replyId: 'r1' });
    vi.mocked(isAnnouncementThreadVisibleTo).mockReset().mockResolvedValue(true);
  });

  it('writes a top-level comment as the given author, open to every reply', async () => {
    expect(await createMobileAnnouncementComment('u1', 'news', 'ja', { body: 'hi' })).toEqual({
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
      await createMobileAnnouncementComment('u1', 'news', 'ja', {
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

  it('hands a refusal back renamed', async () => {
    vi.mocked(insertPost).mockResolvedValue({ error: 'contentTooLong' });

    expect(await createMobileAnnouncementComment('u1', 'news', 'ja', { body: 'x' })).toEqual({
      error: 'contentTooLong',
      status: 422,
    });
  });
});
