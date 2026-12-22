import { beforeEach, describe, expect, it, vi } from 'vitest';

import { isUserBanned as mockIsUserBanned } from '@/lib/moderation/__mocks__/ban';
import { MODERATION_BLOCKED_ERROR, assertNotBlocked } from '@/lib/moderation/block';
import { createNotification } from '@/lib/notifications/notification';
import { getUserMock as mockGetUser } from '@/lib/supabase/__mocks__/server';
import { logActivityEvent } from '@/lib/users/activity-log';

import { toggleFollow } from './toggleFollow';

const mockSelectFromWhere = vi.fn();
const mockSelectProfile = vi.fn();
const mockInsertValues = vi.fn();
/** The rows the follow insert returns: one when it is new, none on a conflict. */
const mockInsertReturning = vi.fn();
const mockDeleteWhere = vi.fn();

vi.mock('@/lib/moderation/block');

vi.mock('@/lib/users/activity-log');

vi.mock('@/lib/notifications/notification');

vi.mock('@/lib/supabase/server');

vi.mock('@/lib/moderation/ban');

vi.mock('@/lib/security/rate-limit');

vi.mock('@/lib/db', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          // Both the auth guard's own-profile lookup and the target user
          // lookup select from `profiles` with `.where(...).limit(1)`, so
          // table identity cannot tell them apart. The guard always runs
          // first, so the first select resolves via mockSelectProfile and
          // every later select via mockSelectFromWhere.
          limit: () =>
            mockSelectProfile.mock.calls.length === 0 ? mockSelectProfile() : mockSelectFromWhere(),
        }),
      }),
    }),
    insert: () => ({
      values: (...args: unknown[]) => {
        mockInsertValues(...args);
        return { onConflictDoNothing: () => ({ returning: mockInsertReturning }) };
      },
    }),
    delete: () => ({
      where: (...args: unknown[]) => {
        mockDeleteWhere(...args);
        return { returning: async () => [{ id: 'follow-1' }] };
      },
    }),
  },
  isPresentableProfile: () => 'presentable',
  profiles: {
    id: 'id',
    username: 'username',
    deletedAt: 'deleted_at',
  },
  userFollows: {
    id: 'id',
    followerId: 'follower_id',
    followingId: 'following_id',
  },
}));

const testUserId = 'user-00000000-0000-0000-0000-000000000001';
const targetProfileId = 'target-00000000-0000-0000-0000-000000000001';

describe('toggleFollow', () => {
  beforeEach(() => {
    mockSelectProfile.mockResolvedValue([{ id: testUserId }]);
  });

  describe('authentication', () => {
    it('should return signInRequired when user is not authenticated', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });

      const result = await toggleFollow('validuser', 'en');
      expect(result).toEqual({ error: 'signInRequired' });
    });
  });

  describe('ban enforcement', () => {
    it('should return banned when user is banned', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(true);

      const result = await toggleFollow('validuser', 'en');
      expect(result).toEqual({ error: 'banned' });
      expect(mockInsertValues).not.toHaveBeenCalled();
    });

    it('should proceed when user is not banned', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(false);
      mockSelectFromWhere.mockResolvedValue([{ id: targetProfileId }]);
      mockInsertReturning.mockResolvedValue([{ id: 'follow-1' }]);

      const result = await toggleFollow('validuser', 'en');
      expect(result).toEqual({ following: true });
      expect(mockIsUserBanned).toHaveBeenCalledWith(testUserId);
    });
  });

  describe('profile requirement', () => {
    it('should return profileRequired when user has no profile', async () => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(false);
      mockSelectProfile.mockResolvedValue([]);

      const result = await toggleFollow('validuser', 'en');
      expect(result).toEqual({ error: 'profileRequired' });
      expect(mockInsertValues).not.toHaveBeenCalled();
      expect(mockDeleteWhere).not.toHaveBeenCalled();
    });
  });

  describe('target user lookup', () => {
    beforeEach(() => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(false);
    });

    it('should return userNotFound when target profile does not exist', async () => {
      mockSelectFromWhere.mockResolvedValue([]);

      const result = await toggleFollow('nonexistent', 'en');
      expect(result).toEqual({ error: 'userNotFound' });
    });

    it('should return cannotFollowSelf when following own profile', async () => {
      mockSelectFromWhere.mockResolvedValue([{ id: testUserId }]);

      const result = await toggleFollow('validuser', 'en');
      expect(result).toEqual({ error: 'cannotFollowSelf' });
    });
  });

  describe('follow toggle', () => {
    beforeEach(() => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(false);
      mockSelectFromWhere.mockResolvedValue([{ id: targetProfileId }]);
    });

    it('should insert follow and return following=true when not previously following', async () => {
      mockInsertReturning.mockResolvedValue([{ id: 'follow-1' }]);

      const result = await toggleFollow('validuser', 'en');
      expect(result).toEqual({ following: true });
      expect(mockInsertValues).toHaveBeenCalledWith({
        followerId: testUserId,
        followingId: targetProfileId,
      });
      expect(mockDeleteWhere).not.toHaveBeenCalled();
    });

    it('should delete follow and return following=false when already following', async () => {
      mockInsertReturning.mockResolvedValue([]);

      const result = await toggleFollow('validuser', 'en');
      expect(result).toEqual({ following: false });
      expect(mockDeleteWhere).toHaveBeenCalledTimes(1);
    });

    it('should rethrow a failed insert without unfollowing', async () => {
      mockInsertReturning.mockRejectedValue(new Error('Connection failed'));

      await expect(toggleFollow('validuser', 'en')).rejects.toThrow('Connection failed');
      expect(mockDeleteWhere).not.toHaveBeenCalled();
    });
  });

  describe('block enforcement', () => {
    beforeEach(() => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(false);
      mockSelectFromWhere.mockResolvedValue([{ id: targetProfileId }]);
    });

    it('rejects the follow when a block exists in either direction', async () => {
      vi.mocked(assertNotBlocked).mockResolvedValueOnce({ error: MODERATION_BLOCKED_ERROR });

      const result = await toggleFollow('validuser', 'en');
      expect(result).toEqual({ error: MODERATION_BLOCKED_ERROR });
      expect(assertNotBlocked).toHaveBeenCalledWith(testUserId, targetProfileId);
      expect(mockInsertValues).not.toHaveBeenCalled();
      expect(mockDeleteWhere).not.toHaveBeenCalled();
    });
  });

  describe('validation order', () => {
    it('should check auth before ban check', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });

      const result = await toggleFollow('validuser', 'en');
      expect(result).toEqual({ error: 'signInRequired' });
      expect(mockIsUserBanned).not.toHaveBeenCalled();
    });
  });

  describe('activity logging and notification', () => {
    beforeEach(() => {
      mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
      mockIsUserBanned.mockResolvedValue(false);
      mockSelectFromWhere.mockResolvedValue([{ id: targetProfileId }]);
    });

    it('should log "follow" activity event and notify the member when following', async () => {
      mockInsertReturning.mockResolvedValue([{ id: 'follow-1' }]);

      await toggleFollow('validuser', 'en');
      expect(logActivityEvent).toHaveBeenCalledWith({
        userId: testUserId,
        action: 'follow',
        targetType: 'user',
        targetId: targetProfileId,
      });
      expect(createNotification).toHaveBeenCalledWith({
        userId: targetProfileId,
        actorId: testUserId,
        type: 'follow',
        targetType: 'user',
        targetId: targetProfileId,
      });
    });

    it('should log "unfollow" activity event and notify nobody when unfollowing', async () => {
      mockInsertReturning.mockResolvedValue([]);

      await toggleFollow('validuser', 'en');
      expect(logActivityEvent).toHaveBeenCalledWith({
        userId: testUserId,
        action: 'unfollow',
        targetType: 'user',
        targetId: targetProfileId,
      });
      expect(createNotification).not.toHaveBeenCalled();
    });
  });
});
