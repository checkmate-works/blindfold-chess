import { redirect } from 'next/navigation';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { requireCurrentTermsAcceptance } from '@/lib/legal/__mocks__/terms-acceptance';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { isUserBanned as mockIsUserBanned } from '@/lib/moderation/__mocks__/ban';
import { getUserMock as mockGetUser } from '@/lib/supabase/__mocks__/server';
import { logActivityEvent } from '@/lib/users/activity-log';

import {
  chunkPostFormData,
  generatedPostId,
  testSlug,
  testUserId,
} from '@/app/[locale]/(public)/chunks/_lib/__test-support__/chunk-post-db-mock';

import { createChunkPost } from './createChunkPost';

const mockInsertValues = vi.fn();
const mockInsertReturning = vi.fn();
const mockGetChunkBySlug = vi.fn();
const mockSelectProfile = vi.fn();

// Terms acceptance defaults to accepted; the refusal case below drives the
// gate inside the shared create-post core.
vi.mock('@/lib/legal/terms-acceptance');

vi.mock('@/lib/moderation/block');

vi.mock('@/lib/users/activity-log');

const mockNotifyFollowersOfNewPost = vi.fn();
const mockCreateNotification = vi.fn();
vi.mock('@/lib/notifications/notification', () => ({
  notifyFollowersOfNewPost: (...args: unknown[]) => mockNotifyFollowersOfNewPost(...args),
  createNotification: (...args: unknown[]) => mockCreateNotification(...args),
}));

vi.mock('@/lib/supabase/server');

vi.mock('@/lib/db', async () => {
  const { chunkPostDbMock } =
    await import('@/app/[locale]/(public)/chunks/_lib/__test-support__/chunk-post-db-mock');

  return chunkPostDbMock(() => ({
    insertValues: mockInsertValues,
    insertReturning: mockInsertReturning,
    selectProfile: mockSelectProfile,
  }));
});

vi.mock('@/lib/moderation/ban');

vi.mock('@/lib/security/rate-limit');

vi.mock('next/navigation');

vi.mock('@/lib/chunks/queries', () => ({
  getChunkBySlug: (slug: string) => mockGetChunkBySlug(slug),
}));

function makeFormData(content: string, replyPermission: string = 'everyone'): FormData {
  return chunkPostFormData({ content, replyPermission });
}

describe('createChunkPost', () => {
  beforeEach(() => {
    mockGetChunkBySlug.mockResolvedValue({ id: 'chunk-1', slug: testSlug });
    mockSelectProfile.mockResolvedValue([{ id: testUserId }]);
  });

  describe('chunk validation', () => {
    it('should return error for non-existent chunk slug', async () => {
      mockGetChunkBySlug.mockResolvedValue(null);

      const result = await createChunkPost('en', 'no-such-chunk', {}, makeFormData('hello'));
      expect(result).toEqual({ error: 'Invalid chunk' });
      expect(mockGetUser).not.toHaveBeenCalled();
    });
  });

  describe('profile requirement', () => {
    it('should return error for an authenticated, non-banned user without a profile', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(false);
      mockSelectProfile.mockResolvedValue([]);

      const result = await createChunkPost('en', testSlug, {}, makeFormData('hello'));
      expect(result).toEqual({ error: 'profileRequired' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });
  });

  describe('terms acceptance', () => {
    it('refuses a member who has not accepted the current terms and inserts nothing', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(false);
      requireCurrentTermsAcceptance.mockResolvedValueOnce({
        error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
      });

      const result = await createChunkPost('en', testSlug, {}, makeFormData('hello'));
      expect(result).toEqual({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
      expect(requireCurrentTermsAcceptance).toHaveBeenCalledWith(testUserId);
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('refuses a body with a blocked word and inserts nothing', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(false);

      const result = await createChunkPost('en', testSlug, {}, makeFormData('what a retard'));
      expect(result).toEqual({ error: 'moderation.inappropriateContent' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });
  });

  describe('successful comment creation', () => {
    beforeEach(() => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(false);
      mockInsertReturning.mockResolvedValue([{ id: generatedPostId }]);
    });

    it('should insert post with topicType=chunk and topicKey=slug', async () => {
      await expect(
        createChunkPost('en', testSlug, {}, makeFormData('Great pattern'))
      ).rejects.toThrow('NEXT_REDIRECT');

      expect(mockInsertValues).toHaveBeenCalledWith({
        userId: testUserId,
        topicType: 'chunk',
        topicKey: testSlug,
        content: 'Great pattern',
        replyPermission: 'everyone',
      });
    });

    // The comment tree only mounts under ?tab=comments: without the param a
    // chunk with linked positions opens on Positions and the author sees no
    // trace of the comment they just wrote.
    it('should redirect to the Comments tab anchored at the new post', async () => {
      await expect(createChunkPost('ja', testSlug, {}, makeFormData('hello'))).rejects.toThrow(
        'NEXT_REDIRECT'
      );

      expect(vi.mocked(redirect)).toHaveBeenCalledWith(
        `/ja/chunks/${testSlug}?tab=comments&toast=post_created#post-${generatedPostId}`
      );
    });
  });

  describe('feed_items emission', () => {
    beforeEach(() => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(false);
      mockInsertReturning.mockResolvedValue([{ id: generatedPostId }]);
    });

    it('should NOT emit a feed_items row for chunk posts', async () => {
      await expect(createChunkPost('en', testSlug, {}, makeFormData('hello'))).rejects.toThrow(
        'NEXT_REDIRECT'
      );

      // Only the topic_posts insert is expected; the feed_items insert is skipped.
      expect(mockInsertValues).toHaveBeenCalledTimes(1);
      expect(mockInsertValues).toHaveBeenCalledWith(
        expect.objectContaining({ topicType: 'chunk' })
      );
    });
  });

  describe('activity logging', () => {
    beforeEach(() => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(false);
      mockInsertReturning.mockResolvedValue([{ id: generatedPostId }]);
    });

    it('should not log an activity event (the topic_post row is the record)', async () => {
      await expect(createChunkPost('en', testSlug, {}, makeFormData('hello'))).rejects.toThrow(
        'NEXT_REDIRECT'
      );

      // A post is a pure INSERT whose row survives in topic_posts, so it is
      // intentionally not duplicated into the activity log.
      expect(logActivityEvent).not.toHaveBeenCalled();
    });
  });
});
