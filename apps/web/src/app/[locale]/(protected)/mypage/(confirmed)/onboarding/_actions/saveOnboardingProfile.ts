'use server';

import { eq } from 'drizzle-orm';

import type { ActionResult } from '@/lib/action-types';
import { authenticateAndCheckBan } from '@/lib/auth';
import { expireLeaderboards, expireProfileCache } from '@/lib/cache-expire';
import { db, profiles } from '@/lib/db';
import type { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { readBio, readCountry } from '@/lib/users/profile-text-rules';

export type SaveOnboardingProfileInput = {
  country: string;
  bio: string;
};

export type SaveOnboardingProfileResult = ActionResult<
  Record<never, never>,
  | 'signInRequired'
  | 'banned'
  | typeof TERMS_ACCEPTANCE_REQUIRED_ERROR
  | 'invalidCountry'
  | 'bioTooLong'
  | 'bioInappropriate'
>;

/**
 * Persist the optional profile fields collected on the post-registration
 * onboarding step (country + bio).
 *
 * The general profile editor uses the `updateProfile` Server Action, which is
 * a *full overwrite* (it requires `displayName` and nulls out every field it
 * does not receive). Reusing it from onboarding — where we only collect a
 * subset — would wipe the rest of the profile. This action updates just those
 * columns instead. The avatar is saved separately and immediately by
 * `AvatarUpload` via `POST /api/profile/avatar`, so it is intentionally not
 * touched here.
 */
export async function saveOnboardingProfile(
  input: SaveOnboardingProfileInput
): Promise<SaveOnboardingProfileResult> {
  const auth = await authenticateAndCheckBan();
  if ('error' in auth) {
    return { error: auth.error === 'banned' ? 'banned' : 'signInRequired' };
  }

  // The bio is shown on the public profile, so it needs the current terms.
  const termsError = await requireCurrentTermsAcceptance(auth.user.id);
  if (termsError) return termsError;

  // Country before bio: when both are invalid, the country error is the one
  // reported.
  const country = readCountry(input.country);
  if (!country.ok) {
    return { error: 'invalidCountry' };
  }

  const bio = readBio(input.bio);
  if (!bio.ok) {
    return { error: bio.error === 'too_long' ? 'bioTooLong' : 'bioInappropriate' };
  }

  const [updated] = await db
    .update(profiles)
    .set({ country: country.country, bio: bio.bio, updatedAt: new Date() })
    .where(eq(profiles.id, auth.user.id))
    .returning({ username: profiles.username });

  // Both columns are rendered on the public profile, which caches the row per
  // username (see `profileCacheTag`). The leaderboards cache the country
  // beside the score.
  if (updated) {
    expireProfileCache(updated.username);
    expireLeaderboards();
  }

  return { success: true };
}
