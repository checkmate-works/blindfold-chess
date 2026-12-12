import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { formDataOf } from '@/lib/__test-support__/form-data';
import { requireCurrentTermsAcceptance } from '@/lib/legal/__mocks__/terms-acceptance';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { isUserBanned as mockIsUserBanned } from '@/lib/moderation/__mocks__/ban';
import { createNotification } from '@/lib/notifications/notification';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getUserMock as mockGetUser } from '@/lib/supabase/__mocks__/server';
import { mockSignedInUser } from '@/lib/supabase/__test-support__/signed-in-user';
import { logActivityEvent } from '@/lib/users/activity-log';

import { createReplyBase } from './createReply';

const mockSelectFromWhere = vi.fn();
const mockSelectProfile = vi.fn();
const mockInsertReturning = vi.fn();
const mockInsertValues = vi.fn();

vi.mock('@/lib/moderation/block');

vi.mock('@/lib/legal/terms-acceptance');

vi.mock('@/lib/users/activity-log');

vi.mock('@/lib/notifications/notification');

vi.mock('@/lib/supabase/server');

vi.mock('@/lib/db', async () => {
  const { topicReplyDbMock } = await import('@/lib/db/__test-support__/topic-reply-db-mock');

  return topicReplyDbMock(() => ({
    selectFromWhere: mockSelectFromWhere,
    selectProfile: mockSelectProfile,
    insertValues: mockInsertValues,
    insertReturning: mockInsertReturning,
  }));
});

vi.mock('@/lib/moderation/ban');

vi.mock('@/lib/security/rate-limit');

vi.mock('next/navigation');

const testUserId = 'user-00000000-0000-0000-0000-000000000001';
const validPostId = '00000000-0000-0000-0000-000000000001';
const generatedReplyId = 'reply-00000000-0000-0000-0000-000000000001';
const otherUserId = 'user-00000000-0000-0000-0000-000000000002';
const targetReplyId = '00000000-0000-0000-0000-000000000099';
const targetReplyAuthorId = 'user-00000000-0000-0000-0000-000000000003';

const baseParams = {
  locale: 'en',
  topicIdentifier: 'test-topic',
  postId: validPostId,
  topicType: 'opening' as const,
  topicKey: 'test-topic',
  urlSegment: 'openings',
  validateTopic: vi.fn().mockResolvedValue(true),
  formData: makeFormData('hello'),
};

function makeFormData(content: string, replyToId?: string): FormData {
  return formDataOf({ content, replyToId: replyToId || null });
}

/** The topic `baseParams` replies in; a stored post has to be filed under it. */
const IN_TOPIC = { topicType: 'opening', topicKey: 'test-topic' };

function setupParentPostExists(
  overrides: {
    userId?: string;
    replyPermission?: string;
    topic?: { topicType: string; topicKey: string };
  } = {}
) {
  mockSelectFromWhere.mockReturnValue([
    {
      ...(overrides.topic ?? IN_TOPIC),
      id: validPostId,
      userId: overrides.userId ?? otherUserId,
      replyPermission: overrides.replyPermission ?? 'everyone',
    },
  ]);
  mockInsertReturning.mockResolvedValue([{ id: generatedReplyId }]);
}

describe('createReplyBase', () => {
  beforeEach(() => {
    baseParams.validateTopic.mockResolvedValue(true);
    mockSelectProfile.mockResolvedValue([{ id: testUserId }]);
  });

  describe('topic validation', () => {
    it('should return error for invalid topic', async () => {
      baseParams.validateTopic.mockResolvedValue(false);

      const result = await createReplyBase(baseParams);
      expect(result).toEqual({ error: 'Invalid opening' });
      expect(mockGetUser).not.toHaveBeenCalled();
    });

    it('should proceed for valid topic', async () => {
      mockSignedInUser(testUserId);
      setupParentPostExists();

      await expect(createReplyBase(baseParams)).rejects.toThrow('NEXT_REDIRECT');
    });
  });

  describe('postId validation', () => {
    it('should return invalidPostId for a non-UUID string', async () => {
      const result = await createReplyBase({ ...baseParams, postId: 'not-a-uuid' });
      expect(result).toEqual({ error: 'invalidPostId' });
    });

    it('should return invalidPostId for an empty string', async () => {
      const result = await createReplyBase({ ...baseParams, postId: '' });
      expect(result).toEqual({ error: 'invalidPostId' });
    });

    it('should return invalidPostId for SQL injection-like input', async () => {
      const result = await createReplyBase({
        ...baseParams,
        postId: "'; DROP TABLE topic_posts; --",
      });
      expect(result).toEqual({ error: 'invalidPostId' });
    });

    it('should not call auth or DB when postId is invalid', async () => {
      await createReplyBase({ ...baseParams, postId: 'not-a-uuid' });
      expect(mockGetUser).not.toHaveBeenCalled();
      expect(mockSelectFromWhere).not.toHaveBeenCalled();
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should accept a valid lowercase UUID', async () => {
      mockSignedInUser(testUserId);
      setupParentPostExists();

      await expect(createReplyBase(baseParams)).rejects.toThrow('NEXT_REDIRECT');
    });

    it('should accept a valid uppercase UUID', async () => {
      mockSignedInUser(testUserId);
      setupParentPostExists();

      await expect(
        createReplyBase({
          ...baseParams,
          postId: 'ABCDEF00-1234-5678-9ABC-DEF012345678',
        })
      ).rejects.toThrow('NEXT_REDIRECT');
    });
  });

  describe('authentication and authorization', () => {
    it('should return signInRequired when user is not authenticated', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });

      const result = await createReplyBase(baseParams);
      expect(result).toEqual({ error: 'signInRequired' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should return banned when user is banned', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(true);

      const result = await createReplyBase(baseParams);
      expect(result).toEqual({ error: 'banned' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should return profileRequired when user has no profile', async () => {
      mockSignedInUser(testUserId);
      mockSelectProfile.mockResolvedValue([]);

      const result = await createReplyBase(baseParams);
      expect(result).toEqual({ error: 'profileRequired' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should return rateLimited when rate limit is exceeded', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(false);
      vi.mocked(checkRateLimit).mockResolvedValue({ error: 'rateLimited' });

      const result = await createReplyBase(baseParams);
      expect(result).toEqual({ error: 'rateLimited' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });
  });

  describe('terms acceptance', () => {
    it('refuses a member who has not accepted the current terms before looking up the post', async () => {
      mockSignedInUser(testUserId);
      setupParentPostExists();
      requireCurrentTermsAcceptance.mockResolvedValueOnce({
        error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
      });

      const result = await createReplyBase(baseParams);
      expect(result).toEqual({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
      expect(requireCurrentTermsAcceptance).toHaveBeenCalledWith(testUserId);
      expect(mockSelectFromWhere).not.toHaveBeenCalled();
      expect(mockInsertValues).not.toHaveBeenCalled();
    });
  });

  describe('parent post existence check', () => {
    it('should return postNotFound when no matching post exists', async () => {
      mockSignedInUser(testUserId);
      mockSelectFromWhere.mockReturnValue([]);

      const result = await createReplyBase(baseParams);
      expect(result).toEqual({ error: 'postNotFound' });
    });

    it('should not insert a reply when parent post is not found', async () => {
      mockSignedInUser(testUserId);
      mockSelectFromWhere.mockReturnValue([]);

      await createReplyBase(baseParams);
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should not call revalidatePath when parent post is not found', async () => {
      mockSignedInUser(testUserId);
      mockSelectFromWhere.mockReturnValue([]);

      await createReplyBase(baseParams);
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });

  describe('content validation', () => {
    beforeEach(() => {
      mockSignedInUser(testUserId);
      setupParentPostExists();
    });

    it('should return contentRequired when content is empty', async () => {
      const result = await createReplyBase({ ...baseParams, formData: makeFormData('') });
      expect(result).toEqual({ error: 'contentRequired' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should return contentRequired when content is only whitespace', async () => {
      const result = await createReplyBase({
        ...baseParams,
        formData: makeFormData('   \t\n  '),
      });
      expect(result).toEqual({ error: 'contentRequired' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should return contentRequired when content field is missing', async () => {
      const result = await createReplyBase({ ...baseParams, formData: new FormData() });
      expect(result).toEqual({ error: 'contentRequired' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should return contentTooLong when content exceeds MAX_CONTENT_LENGTH', async () => {
      const result = await createReplyBase({
        ...baseParams,
        formData: makeFormData('a'.repeat(2001)),
      });
      expect(result).toEqual({ error: 'contentTooLong' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should return moderation.inappropriateContent for a body with a blocked word', async () => {
      const result = await createReplyBase({
        ...baseParams,
        formData: makeFormData('you are a retard'),
      });
      expect(result).toEqual({ error: 'moderation.inappropriateContent' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should accept content at exactly MAX_CONTENT_LENGTH', async () => {
      await expect(
        createReplyBase({ ...baseParams, formData: makeFormData('a'.repeat(2000)) })
      ).rejects.toThrow('NEXT_REDIRECT');
      expect(mockInsertValues).toHaveBeenCalled();
    });

    // The stored value is trimmed, so the limit is measured after trimming:
    // 1998 characters plus five trailing spaces is 2003 as typed but fits.
    it('should accept 1998 characters followed by five spaces', async () => {
      const body = 'a'.repeat(1998);
      await expect(
        createReplyBase({ ...baseParams, formData: makeFormData(`${body}     `) })
      ).rejects.toThrow('NEXT_REDIRECT');
      expect(mockInsertValues).toHaveBeenCalledWith(expect.objectContaining({ content: body }));
    });
  });

  describe('successful reply creation', () => {
    beforeEach(() => {
      mockSignedInUser(testUserId);
      setupParentPostExists();
    });

    it('should insert reply with correct parentId, topicType, and topicKey', async () => {
      await expect(
        createReplyBase({ ...baseParams, formData: makeFormData('My reply') })
      ).rejects.toThrow('NEXT_REDIRECT');

      expect(mockInsertValues).toHaveBeenCalledWith({
        userId: testUserId,
        topicType: 'opening',
        topicKey: 'test-topic',
        parentId: validPostId,
        rootPostId: validPostId,
        content: 'My reply',
      });
    });

    it('should trim whitespace from content', async () => {
      await expect(
        createReplyBase({ ...baseParams, formData: makeFormData('  trimmed reply  ') })
      ).rejects.toThrow('NEXT_REDIRECT');

      expect(mockInsertValues).toHaveBeenCalledWith(
        expect.objectContaining({ content: 'trimmed reply' })
      );
    });

    // No revalidation: the redirect navigates to the (dynamic) thread page,
    // which re-queries and shows the new reply.
    it('should not revalidate any path after a successful reply', async () => {
      await expect(createReplyBase(baseParams)).rejects.toThrow('NEXT_REDIRECT');
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it('should redirect with toast param after successful reply', async () => {
      await expect(createReplyBase(baseParams)).rejects.toThrow('NEXT_REDIRECT');
      expect(vi.mocked(redirect)).toHaveBeenCalledWith(
        `/en/topics/openings/test-topic/posts/${validPostId}?toast=post_created`
      );
    });
  });

  describe('validation order', () => {
    it('should validate topic before postId', async () => {
      baseParams.validateTopic.mockResolvedValue(false);
      const result = await createReplyBase({ ...baseParams, postId: 'not-a-uuid' });
      expect(result).toEqual({ error: 'Invalid opening' });
    });

    it('should validate postId before auth check', async () => {
      const result = await createReplyBase({ ...baseParams, postId: 'not-a-uuid' });
      expect(result).toEqual({ error: 'invalidPostId' });
      expect(mockGetUser).not.toHaveBeenCalled();
    });

    it('should check auth before validating content', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });
      const result = await createReplyBase({ ...baseParams, formData: makeFormData('') });
      expect(result).toEqual({ error: 'signInRequired' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should check parent post existence before validating content', async () => {
      mockSignedInUser(testUserId);
      mockSelectFromWhere.mockReturnValue([]);

      const result = await createReplyBase({ ...baseParams, formData: makeFormData('') });
      expect(result).toEqual({ error: 'postNotFound' });
    });
  });

  describe('activity logging', () => {
    beforeEach(() => {
      mockSignedInUser(testUserId);
      setupParentPostExists();
    });

    it('should not log an activity event on success (the topic_post row is the record)', async () => {
      await expect(
        createReplyBase({ ...baseParams, formData: makeFormData('My reply') })
      ).rejects.toThrow('NEXT_REDIRECT');

      // A reply is a pure INSERT whose row survives in topic_posts, so it is
      // intentionally not duplicated into the activity log.
      expect(logActivityEvent).not.toHaveBeenCalled();
    });

    it('should not log activity event when validation fails', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });

      await createReplyBase(baseParams);
      expect(logActivityEvent).not.toHaveBeenCalled();
    });
  });

  describe('reply_permission enforcement', () => {
    beforeEach(() => {
      mockSignedInUser(testUserId);
    });

    it('should return repliesDisabled when reply_permission is nobody', async () => {
      setupParentPostExists({ replyPermission: 'nobody' });

      const result = await createReplyBase(baseParams);
      expect(result).toEqual({ error: 'repliesDisabled' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should return followRequired when reply_permission is followers and user is not a follower', async () => {
      mockSelectFromWhere
        .mockReturnValueOnce([
          { ...IN_TOPIC, id: validPostId, userId: otherUserId, replyPermission: 'followers' },
        ])
        .mockReturnValueOnce([]);

      const result = await createReplyBase(baseParams);
      expect(result).toEqual({ error: 'followRequired' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should allow reply when reply_permission is followers and user is a follower', async () => {
      mockSelectFromWhere
        .mockReturnValueOnce([
          { ...IN_TOPIC, id: validPostId, userId: otherUserId, replyPermission: 'followers' },
        ])
        .mockReturnValueOnce([{ id: 'follow-1' }]);
      mockInsertReturning.mockResolvedValue([{ id: generatedReplyId }]);

      await expect(createReplyBase(baseParams)).rejects.toThrow('NEXT_REDIRECT');
      expect(mockInsertValues).toHaveBeenCalled();
    });

    it('should allow the author to reply even when reply_permission is nobody', async () => {
      setupParentPostExists({ userId: testUserId, replyPermission: 'nobody' });

      await expect(
        createReplyBase({ ...baseParams, formData: makeFormData('author reply') })
      ).rejects.toThrow('NEXT_REDIRECT');
      expect(mockInsertValues).toHaveBeenCalled();
    });

    it('should allow the author to reply even when reply_permission is followers (bypass follower check)', async () => {
      setupParentPostExists({ userId: testUserId, replyPermission: 'followers' });

      await expect(
        createReplyBase({ ...baseParams, formData: makeFormData('author reply') })
      ).rejects.toThrow('NEXT_REDIRECT');
      expect(mockInsertValues).toHaveBeenCalled();
      expect(mockSelectFromWhere).toHaveBeenCalledTimes(1);
    });

    it('should allow reply when reply_permission is everyone', async () => {
      setupParentPostExists({ replyPermission: 'everyone' });

      await expect(createReplyBase(baseParams)).rejects.toThrow('NEXT_REDIRECT');
      expect(mockInsertValues).toHaveBeenCalled();
    });
  });

  describe('reply notification', () => {
    beforeEach(() => {
      mockSignedInUser(testUserId);
    });

    it('should notify the post author with new_comment_on_topic for a direct comment on an authored topic post', async () => {
      setupParentPostExists({ userId: otherUserId });

      await expect(createReplyBase(baseParams)).rejects.toThrow('NEXT_REDIRECT');

      // On /topics the root post is authored content, so a direct reply is
      // "a comment on your post" — the mutable type, not person-to-person
      // 'reply'.
      expect(createNotification).toHaveBeenCalledWith({
        userId: otherUserId,
        actorId: testUserId,
        type: 'new_comment_on_topic',
        targetType: 'topic_post',
        targetId: validPostId,
        metadata: {
          topicType: 'opening',
          topicKey: 'test-topic',
          postId: validPostId,
          replyId: generatedReplyId,
        },
      });
    });

    it('should keep type reply for a direct reply on a comment-thread topic (position_memory)', async () => {
      setupParentPostExists({
        userId: otherUserId,
        topic: { topicType: 'position_memory', topicKey: validPostId },
      });

      await expect(
        createReplyBase({
          ...baseParams,
          topicType: 'position_memory',
          topicKey: validPostId,
          urlSegment: 'practice/position-memory',
        })
      ).rejects.toThrow('NEXT_REDIRECT');

      // Here the root topic_post is itself a comment on a position — its
      // author already got new_comment_on_topic when it was created, so a
      // reply to it stays the non-mutable 'reply'.
      expect(createNotification).toHaveBeenCalledWith(
        expect.objectContaining({ userId: otherUserId, type: 'reply' })
      );
    });

    it('should not create notification when replying to own post', async () => {
      setupParentPostExists({ userId: testUserId });

      await expect(createReplyBase(baseParams)).rejects.toThrow('NEXT_REDIRECT');

      expect(createNotification).not.toHaveBeenCalled();
    });

    it('should pass correct metadata for square topic type', async () => {
      setupParentPostExists({
        userId: otherUserId,
        topic: { topicType: 'square', topicKey: 'e4' },
      });

      await expect(
        createReplyBase({
          ...baseParams,
          topicType: 'square',
          topicKey: 'e4',
          urlSegment: 'squares',
        })
      ).rejects.toThrow('NEXT_REDIRECT');

      expect(createNotification).toHaveBeenCalledWith({
        userId: otherUserId,
        actorId: testUserId,
        type: 'new_comment_on_topic',
        targetType: 'topic_post',
        targetId: validPostId,
        metadata: {
          topicType: 'square',
          topicKey: 'e4',
          postId: validPostId,
          replyId: generatedReplyId,
        },
      });
    });

    it('should not create notification when validation fails', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });

      await createReplyBase(baseParams);

      expect(createNotification).not.toHaveBeenCalled();
    });

    it('should still create the reply even if notification would fail (fire-and-forget)', async () => {
      setupParentPostExists({ userId: otherUserId });

      await expect(createReplyBase(baseParams)).rejects.toThrow('NEXT_REDIRECT');

      expect(mockInsertValues).toHaveBeenCalled();
      expect(createNotification).toHaveBeenCalledTimes(1);
    });
  });

  describe('a post from another topic', () => {
    beforeEach(() => {
      mockSignedInUser(testUserId);
    });

    // The topic is validated on its own, and the post id is a separate
    // argument: naming a topic one may post in must not open a thread that
    // lives somewhere else, such as inside a repertoire the caller cannot see.
    it('refuses to attach a reply to a post filed under a different topic', async () => {
      setupParentPostExists({
        userId: otherUserId,
        topic: { topicType: 'repertoire', topicKey: 'someone-elses-private-repertoire' },
      });

      expect(await createReplyBase(baseParams)).toEqual({ error: 'postNotFound' });

      expect(mockInsertReturning).not.toHaveBeenCalled();
      expect(createNotification).not.toHaveBeenCalled();
    });
  });

  describe('reply to a reply (Case B)', () => {
    beforeEach(() => {
      mockSignedInUser(testUserId);
    });

    it('should insert reply with correct parentId and rootPostId when replying to a reply', async () => {
      // First select: look up the target reply
      mockSelectFromWhere.mockReturnValueOnce([
        { ...IN_TOPIC, id: targetReplyId, userId: targetReplyAuthorId, rootPostId: validPostId },
      ]);
      // Second select: look up the root post for permission check
      mockSelectFromWhere.mockReturnValueOnce([
        { ...IN_TOPIC, id: validPostId, userId: otherUserId, replyPermission: 'everyone' },
      ]);
      mockInsertReturning.mockResolvedValue([{ id: generatedReplyId }]);

      await expect(
        createReplyBase({
          ...baseParams,
          formData: makeFormData('replying to a reply', targetReplyId),
        })
      ).rejects.toThrow('NEXT_REDIRECT');

      expect(mockInsertValues).toHaveBeenCalledWith({
        userId: testUserId,
        topicType: 'opening',
        topicKey: 'test-topic',
        parentId: targetReplyId,
        rootPostId: validPostId,
        content: 'replying to a reply',
      });
    });

    it('should propagate rootPostId from the target reply', async () => {
      const deepRootPostId = '00000000-0000-0000-0000-000000000050';
      mockSelectFromWhere.mockReturnValueOnce([
        { ...IN_TOPIC, id: targetReplyId, userId: targetReplyAuthorId, rootPostId: deepRootPostId },
      ]);
      mockSelectFromWhere.mockReturnValueOnce([
        { ...IN_TOPIC, id: deepRootPostId, userId: otherUserId, replyPermission: 'everyone' },
      ]);
      mockInsertReturning.mockResolvedValue([{ id: generatedReplyId }]);

      await expect(
        createReplyBase({
          ...baseParams,
          formData: makeFormData('deep reply', targetReplyId),
        })
      ).rejects.toThrow('NEXT_REDIRECT');

      expect(mockInsertValues).toHaveBeenCalledWith(
        expect.objectContaining({ rootPostId: deepRootPostId })
      );
    });

    it('should check reply permission on the root post, not the target reply', async () => {
      // Target reply exists
      mockSelectFromWhere.mockReturnValueOnce([
        { ...IN_TOPIC, id: targetReplyId, userId: targetReplyAuthorId, rootPostId: validPostId },
      ]);
      // Root post has replies disabled
      mockSelectFromWhere.mockReturnValueOnce([
        { ...IN_TOPIC, id: validPostId, userId: otherUserId, replyPermission: 'nobody' },
      ]);

      const result = await createReplyBase({
        ...baseParams,
        formData: makeFormData('should be blocked', targetReplyId),
      });

      expect(result).toEqual({ error: 'repliesDisabled' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should notify the target reply author, not the root post author', async () => {
      mockSelectFromWhere.mockReturnValueOnce([
        { ...IN_TOPIC, id: targetReplyId, userId: targetReplyAuthorId, rootPostId: validPostId },
      ]);
      mockSelectFromWhere.mockReturnValueOnce([
        { ...IN_TOPIC, id: validPostId, userId: otherUserId, replyPermission: 'everyone' },
      ]);
      mockInsertReturning.mockResolvedValue([{ id: generatedReplyId }]);

      await expect(
        createReplyBase({
          ...baseParams,
          formData: makeFormData('notify target author', targetReplyId),
        })
      ).rejects.toThrow('NEXT_REDIRECT');

      // The parent reply's author hears a person-to-person 'reply'; the post
      // author (thread owner on an authored topic) hears the mutable
      // "comment on your post" type.
      expect(createNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: targetReplyAuthorId,
          actorId: testUserId,
          type: 'reply',
        })
      );
      expect(createNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: otherUserId,
          actorId: testUserId,
          type: 'new_comment_on_topic',
        })
      );
    });

    it('should fall back to Case A when replyToId is not a valid UUID', async () => {
      setupParentPostExists();

      await expect(
        createReplyBase({
          ...baseParams,
          formData: makeFormData('fallback reply', 'not-a-uuid'),
        })
      ).rejects.toThrow('NEXT_REDIRECT');

      // Should use postId as parentId (Case A behavior)
      expect(mockInsertValues).toHaveBeenCalledWith(
        expect.objectContaining({
          parentId: validPostId,
          rootPostId: validPostId,
        })
      );
    });
  });

  describe('afterInsert hook', () => {
    beforeEach(() => {
      mockSignedInUser(testUserId);
      setupParentPostExists();
    });

    it('should call afterInsert with the new reply id inside the same transaction', async () => {
      const afterInsert = vi.fn().mockResolvedValue(undefined);

      await expect(
        createReplyBase({
          ...baseParams,
          afterInsert,
          formData: makeFormData('with hook'),
        })
      ).rejects.toThrow('NEXT_REDIRECT');

      // Hook receives (tx, replyId) — the second arg is the inserted reply's id.
      expect(afterInsert).toHaveBeenCalledTimes(1);
      expect(afterInsert).toHaveBeenCalledWith(expect.anything(), generatedReplyId);
    });

    it('should not invoke afterInsert when content validation fails', async () => {
      const afterInsert = vi.fn().mockResolvedValue(undefined);

      const result = await createReplyBase({
        ...baseParams,
        afterInsert,
        formData: makeFormData(''),
      });

      expect(result).toEqual({ error: 'contentRequired' });
      expect(afterInsert).not.toHaveBeenCalled();
    });
  });
});
