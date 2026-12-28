import { revalidateTag } from 'next/cache';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  EXP_LEADERBOARD_CACHE_TAG,
  LEADERBOARD_CACHE_TAG,
  profileCacheTag,
} from '@/lib/cache-tags';
import { whereThenReturning } from '@/lib/db/__test-support__/query-chain';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { isUserBanned as mockIsUserBanned } from '@/lib/moderation/__mocks__/ban';
import { getUserMock as mockGetUser } from '@/lib/supabase/__mocks__/server';

import { saveOnboardingProfile } from './saveOnboardingProfile';

const mockSet = vi.fn<(values: unknown) => void>();
const mockWhere = vi.fn<() => unknown[]>().mockReturnValue([{ username: 'tester' }]);

vi.mock('@/lib/supabase/server');

vi.mock('@/lib/moderation/ban');

vi.mock('@/lib/legal/terms-acceptance');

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

const testUserId = 'user-00000000-0000-0000-0000-000000000001';

describe('saveOnboardingProfile', () => {
  beforeEach(() => {
    mockGetUser.mockResolvedValue({ data: { user: { id: testUserId } } });
    mockIsUserBanned.mockResolvedValue(false);
  });

  describe('authentication', () => {
    it('should return signInRequired when user is not authenticated', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null } });

      const result = await saveOnboardingProfile({ country: 'JP', bio: '' });

      expect(result).toEqual({ error: 'signInRequired' });
      expect(mockWhere).not.toHaveBeenCalled();
    });

    it('should return banned when user is banned', async () => {
      mockIsUserBanned.mockResolvedValue(true);

      const result = await saveOnboardingProfile({ country: 'JP', bio: '' });

      expect(result).toEqual({ error: 'banned' });
      expect(mockWhere).not.toHaveBeenCalled();
    });

    it('refuses a member who has not accepted the current terms and writes nothing', async () => {
      vi.mocked(requireCurrentTermsAcceptance).mockResolvedValueOnce({
        error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
      });

      const result = await saveOnboardingProfile({ country: 'JP', bio: 'Hello' });

      expect(result).toEqual({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
      expect(requireCurrentTermsAcceptance).toHaveBeenCalledWith(testUserId);
      expect(mockSet).not.toHaveBeenCalled();
    });
  });

  describe('country validation', () => {
    it('should reject a country code that is not two letters', async () => {
      const result = await saveOnboardingProfile({ country: 'USA', bio: '' });

      expect(result).toEqual({ error: 'invalidCountry' });
      expect(mockWhere).not.toHaveBeenCalled();
    });

    // "ZZ" is well-formed but unassigned in ISO 3166-1, so a bare two-letter
    // check accepts it. This action is the trust boundary — the onboarding
    // form's country <select> can be bypassed by invoking the action directly
    // — and a stored "ZZ" then fails silently: a broken flag on the public
    // profile, and an ad country comparison that never matches.
    it('should reject a two-letter code that is not a real ISO 3166-1 country', async () => {
      const result = await saveOnboardingProfile({ country: 'ZZ', bio: '' });

      expect(result).toEqual({ error: 'invalidCountry' });
      expect(mockWhere).not.toHaveBeenCalled();
    });

    it('should accept a lowercase real code by uppercasing it before the check', async () => {
      const result = await saveOnboardingProfile({ country: 'jp', bio: '' });

      expect(result).toEqual({ success: true });
      expect(mockSet).toHaveBeenCalledWith(expect.objectContaining({ country: 'JP' }));
    });

    it('should store null for an empty country', async () => {
      const result = await saveOnboardingProfile({ country: '   ', bio: '' });

      expect(result).toEqual({ success: true });
      expect(mockSet).toHaveBeenCalledWith(expect.objectContaining({ country: null }));
    });
  });

  describe('bio validation', () => {
    it('should reject a bio longer than 500 characters', async () => {
      const result = await saveOnboardingProfile({ country: '', bio: 'a'.repeat(501) });

      expect(result).toEqual({ error: 'bioTooLong' });
      expect(mockWhere).not.toHaveBeenCalled();
    });

    it('should reject a bio holding a term of the conversation block list', async () => {
      const result = await saveOnboardingProfile({ country: '', bio: 'what a whore' });

      expect(result).toEqual({ error: 'bioInappropriate' });
      expect(mockWhere).not.toHaveBeenCalled();
    });
  });

  describe('successful save', () => {
    it('should persist both columns and expire the public profile cache', async () => {
      const result = await saveOnboardingProfile({ country: 'JP', bio: 'I love chess' });

      expect(result).toEqual({ success: true });
      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({ country: 'JP', bio: 'I love chess' })
      );
      expect(revalidateTag).toHaveBeenCalledWith(profileCacheTag('tester'), { expire: 0 });
    });

    it('expires both leaderboards, whose cached rows carry the country', async () => {
      await saveOnboardingProfile({ country: 'JP', bio: '' });

      expect(revalidateTag).toHaveBeenCalledWith(LEADERBOARD_CACHE_TAG, { expire: 0 });
      expect(revalidateTag).toHaveBeenCalledWith(EXP_LEADERBOARD_CACHE_TAG, { expire: 0 });
    });
  });
});
