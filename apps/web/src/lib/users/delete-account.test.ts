import { revalidateTag } from 'next/cache';

import * as Sentry from '@sentry/nextjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  EXP_LEADERBOARD_CACHE_TAG,
  LEADERBOARD_CACHE_TAG,
  profileCacheTag,
} from '@/lib/cache-tags';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import {
  chunks,
  feedItems,
  gameComments,
  games,
  likes,
  positions,
  profiles,
  repertoires,
  topicPosts,
} from '@/lib/db/schema';
import { createAdminClient } from '@/lib/supabase/admin';
import { logActivityEvent } from '@/lib/users/activity-log';

import {
  PROFILE_PII_COLUMNS,
  cleanUpDeletedAccount,
  deleteAccount,
  retireOwnedLeftovers,
} from './delete-account';

const mockDeleteUser = vi.fn();
const mockList = vi.fn();
const mockRemove = vi.fn();
const mockCancelAllActiveSubscriptions = vi.fn();
const mockRevokeAppleTokens = vi.fn();
const mockDeletePushTokensForUser = vi.fn();
const mockDeleteStreakSettings = vi.fn();
const mockDeletePositionDraftsForUser = vi.fn();
const mockDeleteMemberArticlesOfUser = vi.fn();

const mockSet = vi.fn();
const mockUpdate = () => ({
  set: (values: Record<string, unknown>) => {
    mockSet(values);
    return { where: mockWhere };
  },
});
// The edit-request rejection awaits `update(...).set(...).where(...)` directly
// while the profile anonymisation chains `.returning({ username })` and the
// chunk soft-delete `.returning({ id })` onto it, so the stub has to be a
// thenable AND a builder.
const mockReturning = vi
  .fn()
  .mockResolvedValue([{ username: 'retained-name', id: 'retired-chunk-id' }]);
const mockWhere = vi.fn((..._args: unknown[]) => ({
  returning: mockReturning,
  then: (resolve: (value: unknown) => unknown) => resolve(undefined),
}));

// `db.delete(likes).where(...)` — capture the WHERE condition so we can read
// back which target_type each received-likes deletion scoped to.
const mockDeleteWhere = vi.fn().mockResolvedValue(undefined);
const mockDelete = vi.fn((..._args: unknown[]) => ({ where: mockDeleteWhere }));
// `db.select({ id }).from(table).where(...)` — the owned-content subquery fed
// to `inArray`. Records the `from` table and the owner-column predicate.
const mockSelectWhere = vi.fn(() => 'owned-content-subquery');
const mockSelectFrom = vi.fn(() => ({ where: mockSelectWhere }));
const mockSelect = vi.fn((..._args: unknown[]) => ({ from: mockSelectFrom }));

vi.mock('@sentry/nextjs');

// drizzle-orm helpers are mocked as passthrough capturers: the mocked `db`
// chain ignores the conditions, but we keep their raw args so assertions can
// read the scoped target_type / owner column without a real query builder.
vi.mock('drizzle-orm', () => ({
  and: (...conds: unknown[]) => ({ __and: conds }),
  eq: (column: unknown, value: unknown) => ({ __eq: [column, value] }),
  inArray: (column: unknown, values: unknown) => ({ __inArray: [column, values] }),
  isNull: (column: unknown) => ({ __isNull: column }),
}));

vi.mock('@/lib/billing/cancel-subscriptions', () => ({
  cancelAllActiveSubscriptions: (...args: unknown[]) => mockCancelAllActiveSubscriptions(...args),
}));

vi.mock('@/lib/apple/refresh-tokens', () => ({
  revokeAppleTokens: (...args: unknown[]) => mockRevokeAppleTokens(...args),
}));

vi.mock('@/lib/push/tokens', () => ({
  deletePushTokensForUser: (...args: unknown[]) => mockDeletePushTokensForUser(...args),
}));

vi.mock('@/lib/streak/preferences', () => ({
  deleteStreakSettings: (...args: unknown[]) => mockDeleteStreakSettings(...args),
}));

vi.mock('@/lib/articles/member-article-mutations', () => ({
  deleteMemberArticlesOfUser: (...args: unknown[]) => mockDeleteMemberArticlesOfUser(...args),
}));

vi.mock('@/lib/position-drafts/delete-for-user', () => ({
  deletePositionDraftsForUser: (...args: unknown[]) => mockDeletePositionDraftsForUser(...args),
}));

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    update: () => mockUpdate(),
    transaction: (run: (tx: { update: typeof mockUpdate }) => Promise<unknown>) =>
      run({ update: mockUpdate }),
    delete: (...args: unknown[]) => mockDelete(...args),
    select: (...args: unknown[]) => mockSelect(...args),
  },
}));

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    auth: {
      admin: {
        deleteUser: mockDeleteUser,
      },
    },
    storage: {
      from: () => ({
        list: mockList,
        remove: mockRemove,
      }),
    },
  }),
}));

// delete-account.ts must NOT log to the activity log; mocking lets us assert it.
vi.mock('@/lib/users/activity-log');

const testUserId = 'user-id-00000000-0000-0000-0000-000000000001';

describe('deleteAccount', () => {
  beforeEach(() => {
    mockDeleteUser.mockResolvedValue({ error: null });
    mockList.mockResolvedValue({ data: [{ name: 'avatar.webp' }] });
    mockRemove.mockResolvedValue({ data: [], error: null });
    mockCancelAllActiveSubscriptions.mockResolvedValue(undefined);
    mockRevokeAppleTokens.mockResolvedValue({ revoked: 0 });
    mockDeleteMemberArticlesOfUser.mockResolvedValue(undefined);
  });

  it('soft-deletes the auth user first', async () => {
    const result = await deleteAccount(testUserId);

    expect(result).toEqual({ ok: true });
    expect(mockDeleteUser).toHaveBeenCalledWith(testUserId, true);
  });

  describe('Stripe subscription cancellation', () => {
    it('cancels subscriptions before soft-deleting the auth user', async () => {
      const order: string[] = [];
      mockCancelAllActiveSubscriptions.mockImplementation(async () => {
        order.push('cancel');
      });
      mockDeleteUser.mockImplementation(async () => {
        order.push('deleteUser');
        return { error: null };
      });

      await deleteAccount(testUserId);

      expect(mockCancelAllActiveSubscriptions).toHaveBeenCalledWith(testUserId);
      expect(order).toEqual(['cancel', 'deleteUser']);
    });

    it('aborts and does not soft-delete when cancellation fails', async () => {
      mockCancelAllActiveSubscriptions.mockRejectedValue(new Error('Stripe is down'));
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await deleteAccount(testUserId);

      expect(result).toEqual({ ok: false, error: 'failed_to_cancel_subscription' });
      expect(mockDeleteUser).not.toHaveBeenCalled();
      expect(mockSet).not.toHaveBeenCalled();
      expect(mockDelete).not.toHaveBeenCalled();
      expect(mockRemove).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });
  });

  describe('member articles', () => {
    it('deletes only the drafts by default, keeping published articles for anonymisation', async () => {
      await deleteAccount(testUserId);

      expect(mockDeleteMemberArticlesOfUser).toHaveBeenCalledWith(testUserId, 'drafts');
    });

    it('deletes only the drafts when the member did not opt in', async () => {
      await deleteAccount(testUserId, { deleteArticles: false });

      expect(mockDeleteMemberArticlesOfUser).toHaveBeenCalledWith(testUserId, 'drafts');
    });

    it('deletes every article when the member chose to delete them', async () => {
      await deleteAccount(testUserId, { deleteArticles: true });

      expect(mockDeleteMemberArticlesOfUser).toHaveBeenCalledWith(testUserId, 'all');
    });

    it('deletes them after the Stripe cancellation and before the auth soft-delete', async () => {
      const order: string[] = [];
      mockCancelAllActiveSubscriptions.mockImplementation(async () => {
        order.push('cancel');
      });
      mockDeleteMemberArticlesOfUser.mockImplementation(async () => {
        order.push('articles');
      });
      mockDeleteUser.mockImplementation(async () => {
        order.push('deleteUser');
        return { error: null };
      });

      await deleteAccount(testUserId);

      expect(order).toEqual(['cancel', 'articles', 'deleteUser']);
    });

    it('fails the deletion and keeps the account when the articles cannot be deleted', async () => {
      mockDeleteMemberArticlesOfUser.mockRejectedValue(new Error('Storage is down'));

      const result = await deleteAccount(testUserId, { deleteArticles: true });

      expect(result).toEqual({ ok: false, error: 'failed_to_delete_articles' });
      expect(Sentry.captureException).toHaveBeenCalled();
      expect(mockDeleteUser).not.toHaveBeenCalled();
      expect(mockSet).not.toHaveBeenCalled();
      expect(mockRemove).not.toHaveBeenCalled();
    });

    it('does not delete articles when the Stripe cancellation fails', async () => {
      mockCancelAllActiveSubscriptions.mockRejectedValue(new Error('Stripe is down'));

      await deleteAccount(testUserId, { deleteArticles: true });

      expect(mockDeleteMemberArticlesOfUser).not.toHaveBeenCalled();
    });

    it('is not part of the cleanup the recovery sweep re-runs, which cannot know the choice', async () => {
      await cleanUpDeletedAccount(createAdminClient(), testUserId, new Date());

      expect(mockDeleteMemberArticlesOfUser).not.toHaveBeenCalled();
    });
  });

  it('returns an error and skips cleanup when auth deletion fails', async () => {
    mockDeleteUser.mockResolvedValue({ error: new Error('Admin API error') });

    const result = await deleteAccount(testUserId);

    expect(result).toEqual({ ok: false, error: 'failed_to_delete_auth_user' });
    expect(mockSet).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();
    expect(mockRemove).not.toHaveBeenCalled();
  });

  describe('cleanup failure after the auth user is deleted', () => {
    // The account is already gone once deleteUser succeeds, so a failing
    // cleanup step must not be reported to the caller as "not deleted".
    it('still succeeds, reports to Sentry, and runs the remaining steps when anonymisation throws', async () => {
      mockReturning.mockRejectedValueOnce(new Error('connection reset'));
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await deleteAccount(testUserId);

      expect(result).toEqual({ ok: true });
      expect(Sentry.captureException).toHaveBeenCalledWith(expect.any(Error), {
        tags: { step: 'anonymise profile' },
        extra: { userId: testUserId },
      });
      // The later steps were not skipped by the earlier failure.
      expect(mockDelete).toHaveBeenCalledTimes(8);
      expect(mockRemove).toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it('still succeeds and reports to Sentry when the received-likes deletion throws', async () => {
      mockDeleteWhere.mockRejectedValueOnce(new Error('statement timeout'));
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await deleteAccount(testUserId);

      expect(result).toEqual({ ok: true });
      expect(Sentry.captureException).toHaveBeenCalledWith(expect.any(Error), {
        tags: { step: 'delete received likes' },
        extra: { userId: testUserId },
      });
      expect(mockRemove).toHaveBeenCalled();
      errorSpy.mockRestore();
    });
  });

  describe('profile anonymisation', () => {
    it('NULLs all PII columns, including x / instagram / youtube', async () => {
      await deleteAccount(testUserId);

      const values = mockSet.mock.calls[0][0];

      for (const column of PROFILE_PII_COLUMNS) {
        expect(values[column]).toBeNull();
      }
      expect(values.xUsername).toBeNull();
      expect(values.instagramUsername).toBeNull();
      expect(values.youtubeHandle).toBeNull();
    });

    it('expires the public profile cache so the withdrawn profile stops rendering', async () => {
      // The /u/[username] read is cached per username and filters
      // deleted_at IS NULL; without this expiry the anonymised-away PII would
      // keep being served for up to an hour.
      await deleteAccount(testUserId);

      expect(revalidateTag).toHaveBeenCalledWith(profileCacheTag('retained-name'), { expire: 0 });
    });

    it('expires both leaderboards, whose cached rows carry the name', async () => {
      await deleteAccount(testUserId);

      expect(revalidateTag).toHaveBeenCalledWith(LEADERBOARD_CACHE_TAG, { expire: 0 });
      expect(revalidateTag).toHaveBeenCalledWith(EXP_LEADERBOARD_CACHE_TAG, { expire: 0 });
    });

    it('does not touch username or bannedAt', async () => {
      await deleteAccount(testUserId);

      const values = mockSet.mock.calls[0][0];
      expect('username' in values).toBe(false);
      expect('bannedAt' in values).toBe(false);
      expect('id' in values).toBe(false);
      expect('createdAt' in values).toBe(false);
    });

    it('only touches a profile not yet marked deleted, so a re-run is a no-op', async () => {
      await deleteAccount(testUserId);

      const where = mockWhere.mock.calls
        .map((c) => c[0] as { __and?: unknown[] })
        .find((w) => w.__and?.some((p) => (p as { __eq?: unknown[] }).__eq?.[0] === profiles.id));
      expect(where?.__and).toEqual([
        { __eq: [profiles.id, testUserId] },
        { __isNull: profiles.deletedAt },
      ]);
    });

    it('stamps deletedAt and updatedAt', async () => {
      await deleteAccount(testUserId);

      const values = mockSet.mock.calls[0][0];
      expect(values.deletedAt).toBeInstanceOf(Date);
      expect(values.updatedAt).toBeInstanceOf(Date);
    });
  });

  describe('activity log', () => {
    it('does not record a delete_account activity event', async () => {
      await deleteAccount(testUserId);

      expect(vi.mocked(logActivityEvent)).not.toHaveBeenCalled();
    });
  });

  describe('received likes (獲得したいいね) deletion', () => {
    /** Read back the `target_type` each `db.delete(likes).where(...)` scoped to. */
    const deletedTargetTypes = () =>
      mockDeleteWhere.mock.calls.map((call) => {
        const cond = call[0] as { __and: { __eq: [unknown, unknown] }[] };
        return cond.__and[0].__eq[1];
      });

    it('deletes received likes for every likeable owned-content type', async () => {
      await deleteAccount(testUserId);

      // Every target_type a user can own + receive likes on. If a new likeable
      // entity is added, this list (and LIKEABLE_OWNED_CONTENT) must grow.
      expect(deletedTargetTypes()).toEqual([
        'topic_post',
        'position',
        'chunk',
        'repertoire',
        'game',
        'game_comment',
        'member_joined',
        'challenge_rank_update',
      ]);
    });

    it('scopes each deletion to content owned by the withdrawing user', async () => {
      await deleteAccount(testUserId);

      // The owned-content subquery selects ids from the content table filtered
      // by its owner column = the withdrawing user.
      const ownerPredicates = mockSelectWhere.mock.calls.map(
        (call) => (call as unknown as [{ __eq: [unknown, unknown] }])[0].__eq
      );
      expect(ownerPredicates).toEqual([
        [topicPosts.userId, testUserId],
        [positions.userId, testUserId],
        [chunks.userId, testUserId],
        [repertoires.userId, testUserId],
        [games.authorId, testUserId],
        [gameComments.authorId, testUserId],
        [feedItems.actorId, testUserId],
        [feedItems.actorId, testUserId],
      ]);
    });

    it('deletes from the likes table, fed by the owned-content subquery', async () => {
      await deleteAccount(testUserId);

      // Each delete targets `likes`, matching target_id ∈ the owned-content
      // subquery (the "given" likes — user_id-keyed — are left untouched).
      expect(mockDelete).toHaveBeenCalledTimes(8);
      for (const call of mockDeleteWhere.mock.calls) {
        const cond = call[0] as { __and: { __inArray: [unknown, unknown] }[] };
        expect(cond.__and[1].__inArray).toEqual([likes.targetId, 'owned-content-subquery']);
      }
    });
  });

  describe('draft chunk cleanup', () => {
    // The chunks soft-delete is the UPDATE that stamps only `deletedAt` (the
    // profile anonymisation UPDATE also stamps `updatedAt`).
    const draftChunkUpdate = () =>
      mockSet.mock.calls.find((c) => 'deletedAt' in c[0] && !('updatedAt' in c[0]));
    const draftChunkWhere = () =>
      mockWhere.mock.calls
        .map((c) => c[0] as { __and?: { __eq?: [unknown, unknown]; __isNull?: unknown }[] })
        .find((w) => w.__and?.some((p) => p.__eq?.[0] === chunks.status));

    it('soft-deletes only the withdrawing user’s draft chunks', async () => {
      await deleteAccount(testUserId);

      // Stamps deletedAt (soft delete), not a hard DELETE.
      expect(draftChunkUpdate()?.[0]).toEqual({ deletedAt: expect.any(Date) });

      // Scoped to user_id = caller AND status = 'draft' AND not already deleted,
      // so published chunks (and other users') are untouched.
      const where = draftChunkWhere();
      expect(where?.__and).toEqual([
        { __eq: [chunks.userId, testUserId] },
        { __eq: [chunks.status, 'draft'] },
        { __isNull: chunks.deletedAt },
      ]);
    });

    it('does not soft-delete drafts when auth deletion fails', async () => {
      mockDeleteUser.mockResolvedValue({ error: new Error('Admin API error') });

      await deleteAccount(testUserId);

      expect(draftChunkUpdate()).toBeUndefined();
    });
  });

  describe('Sign in with Apple revocation', () => {
    it("revokes the user's Apple tokens after the auth soft-delete", async () => {
      const order: string[] = [];
      mockDeleteUser.mockImplementation(async () => {
        order.push('deleteUser');
        return { error: null };
      });
      mockRevokeAppleTokens.mockImplementation(async () => {
        order.push('revoke');
        return { revoked: 1 };
      });

      await deleteAccount(testUserId);

      expect(mockRevokeAppleTokens).toHaveBeenCalledWith(testUserId);
      expect(order).toEqual(['deleteUser', 'revoke']);
    });

    it('still succeeds and reports to Sentry when Apple cannot be reached', async () => {
      mockRevokeAppleTokens.mockRejectedValueOnce(new Error('fetch failed'));

      const result = await deleteAccount(testUserId);

      expect(result).toEqual({ ok: true });
      expect(Sentry.captureException).toHaveBeenCalled();
      expect(mockRemove).toHaveBeenCalled();
    });

    it('does not revoke when the auth deletion fails', async () => {
      mockDeleteUser.mockResolvedValueOnce({ error: { message: 'boom' } });

      await deleteAccount(testUserId);

      expect(mockRevokeAppleTokens).not.toHaveBeenCalled();
    });
  });

  describe('push tokens and streak settings', () => {
    it('deletes them right after the auth soft-delete, so no reminder reaches the device', async () => {
      await deleteAccount(testUserId);

      expect(mockDeletePushTokensForUser).toHaveBeenCalledWith(testUserId);
      expect(mockDeleteStreakSettings).toHaveBeenCalledWith(testUserId);
    });

    it('still succeeds and reports to Sentry when the deletion throws', async () => {
      mockDeletePushTokensForUser.mockRejectedValueOnce(new Error('connection reset'));

      const result = await deleteAccount(testUserId);

      expect(result).toEqual({ ok: true });
      expect(Sentry.captureException).toHaveBeenCalled();
      expect(mockRemove).toHaveBeenCalled();
    });

    it('does not delete them when the auth deletion fails', async () => {
      mockDeleteUser.mockResolvedValueOnce({ error: { message: 'boom' } });

      await deleteAccount(testUserId);

      expect(mockDeletePushTokensForUser).not.toHaveBeenCalled();
      expect(mockDeleteStreakSettings).not.toHaveBeenCalled();
    });
  });

  describe('position drafts', () => {
    it('deletes them right after the auth soft-delete, not at the purge', async () => {
      await deleteAccount(testUserId);

      expect(mockDeletePositionDraftsForUser).toHaveBeenCalledWith(testUserId);
    });

    it('still succeeds and reports to Sentry when the deletion throws', async () => {
      mockDeletePositionDraftsForUser.mockRejectedValueOnce(new Error('connection reset'));

      const result = await deleteAccount(testUserId);

      expect(result).toEqual({ ok: true });
      expect(Sentry.captureException).toHaveBeenCalled();
      expect(mockRemove).toHaveBeenCalled();
    });

    it('does not delete them when the auth deletion fails', async () => {
      mockDeleteUser.mockResolvedValueOnce({ error: { message: 'boom' } });

      await deleteAccount(testUserId);

      expect(mockDeletePositionDraftsForUser).not.toHaveBeenCalled();
    });
  });

  describe('avatar storage cleanup', () => {
    it('removes the avatar file(s) from Storage', async () => {
      await deleteAccount(testUserId);

      expect(mockRemove).toHaveBeenCalledWith([`${testUserId}/avatar.webp`]);
    });

    it('skips remove when there are no avatar files', async () => {
      mockList.mockResolvedValue({ data: [] });

      await deleteAccount(testUserId);

      expect(mockRemove).not.toHaveBeenCalled();
    });

    it('still succeeds when Storage removal throws (best-effort)', async () => {
      mockList.mockRejectedValue(new Error('Storage down'));
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const result = await deleteAccount(testUserId);

      expect(result).toEqual({ ok: true });
      expect(warnSpy).toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });

  describe("cleanUpDeletedAccount (shared with the purge cron's recovery sweep)", () => {
    const originalDeletion = new Date('2026-10-01T12:00:00.000Z');

    it('stamps the given deletion time, not the time of the retry', async () => {
      const ok = await cleanUpDeletedAccount(createAdminClient(), testUserId, originalDeletion);

      expect(ok).toBe(true);
      const profileUpdate = mockSet.mock.calls.find((c) => 'updatedAt' in c[0]);
      expect(profileUpdate?.[0].deletedAt).toBe(originalDeletion);
    });

    it('returns false when a step fails, after still running the others', async () => {
      mockReturning.mockRejectedValueOnce(new Error('connection reset'));
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const ok = await cleanUpDeletedAccount(createAdminClient(), testUserId, originalDeletion);

      expect(ok).toBe(false);
      expect(mockDelete).toHaveBeenCalledTimes(8);
      expect(mockRemove).toHaveBeenCalled();
      errorSpy.mockRestore();
    });
  });

  describe('retireOwnedLeftovers (run by the purge before each hard delete)', () => {
    it('retires drafts, deletes received likes and revokes Apple tokens, without touching the profile', async () => {
      await retireOwnedLeftovers(testUserId);

      expect(mockSet.mock.calls).toEqual([
        [{ deletedAt: expect.any(Date) }],
        [{ status: 'rejected', resolvedAt: expect.any(Date), resolverId: testUserId }],
      ]);
      expect(mockDelete).toHaveBeenCalledTimes(8);
      expect(mockRevokeAppleTokens).toHaveBeenCalledWith(testUserId);
      expect(mockRemove).not.toHaveBeenCalled();
    });

    it('throws when an Apple token could not be revoked, holding the hard delete back', async () => {
      mockRevokeAppleTokens.mockRejectedValueOnce(new Error('invalid_client'));

      await expect(retireOwnedLeftovers(testUserId)).rejects.toThrow('invalid_client');
    });

    it('throws when a step fails, so the purge can hold the hard delete back', async () => {
      mockDeleteWhere.mockRejectedValueOnce(new Error('statement timeout'));

      await expect(retireOwnedLeftovers(testUserId)).rejects.toThrow('statement timeout');
    });
  });
});
