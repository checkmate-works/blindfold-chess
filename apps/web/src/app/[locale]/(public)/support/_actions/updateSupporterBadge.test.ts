import { revalidateTag } from 'next/cache';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  EXP_LEADERBOARD_CACHE_TAG,
  LEADERBOARD_CACHE_TAG,
  profileCacheTag,
} from '@/lib/cache-tags';
import { whereThenReturning } from '@/lib/db/__test-support__/query-chain';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { isUserBanned as mockIsUserBanned } from '@/lib/moderation/__mocks__/ban';
import { getUserMock as mockGetUser } from '@/lib/supabase/__mocks__/server';

import { updateSupporterBadge } from './updateSupporterBadge';

const mockSet = vi.fn();
const mockWhere = vi.fn<() => unknown[]>().mockReturnValue([{ username: 'tester' }]);

vi.mock('@/lib/supabase/server');
vi.mock('@/lib/moderation/ban');
vi.mock('@/lib/security/rate-limit');

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    update: () => ({
      set: (values: unknown) => {
        mockSet(values);
        return { where: whereThenReturning(mockWhere) };
      },
    }),
  },
}));

describe('updateSupporterBadge', () => {
  beforeEach(() => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-1' } } });
    mockIsUserBanned.mockResolvedValue(false);
  });

  it('requires sign-in', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });

    expect(await updateSupporterBadge({ shape: 'heart', color: 'gold' })).toEqual({
      error: 'signInRequired',
    });
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('saves any offered shape with any offered colour', async () => {
    expect(await updateSupporterBadge({ shape: 'crown', color: 'green' })).toEqual({
      success: true,
    });
    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({ supporterBadgeShape: 'crown', supporterBadgeColor: 'green' })
    );
  });

  it.each([
    ['an unknown shape', { shape: 'dragon', color: 'gold' }],
    ['an unknown colour', { shape: 'heart', color: '#ff0000' }],
  ])('refuses %s without writing', async (_label, input) => {
    expect(await updateSupporterBadge(input)).toEqual({ error: 'invalid_badge' });
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('reports not_supporter when the guarded update matches no row', async () => {
    // The UPDATE carries `supporter_since IS NOT NULL`, so a member who never
    // supported updates nothing.
    mockWhere.mockReturnValueOnce([]);

    expect(await updateSupporterBadge({ shape: 'heart', color: 'gold' })).toEqual({
      error: 'not_supporter',
    });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it.each([
    ['set', { shape: 'heart', color: 'gold' }],
    ['taken off', null],
  ])(
    'expires the public profile and both leaderboards when the badge is %s',
    async (_label, input) => {
      await updateSupporterBadge(input);

      expect(revalidateTag).toHaveBeenCalledWith(profileCacheTag('tester'), { expire: 0 });
      expect(revalidateTag).toHaveBeenCalledWith(LEADERBOARD_CACHE_TAG, { expire: 0 });
      expect(revalidateTag).toHaveBeenCalledWith(EXP_LEADERBOARD_CACHE_TAG, { expire: 0 });
    }
  );

  it('takes the badge off with null, clearing both columns', async () => {
    expect(await updateSupporterBadge(null)).toEqual({ success: true });
    expect(mockSet).toHaveBeenCalledWith(
      expect.objectContaining({ supporterBadgeShape: null, supporterBadgeColor: null })
    );
  });
});
