import { validateUsername } from '@blindfold-chess/features/username';
import 'server-only';

import type { ActionResult } from '@/lib/action-types';
import { userHasProfile } from '@/lib/auth';
import { expireProfileCache } from '@/lib/cache-expire';
import { isLameName } from '@/lib/content/lame-name';
import { db, profiles, signupPlatforms } from '@/lib/db';
import { isUniqueViolation } from '@/lib/db/extract-pg-error-code';
import { CURRENT_TERMS_VERSION } from '@/lib/legal/terms';
import { recordTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { checkDisplayName, readCountry } from '@/lib/users/profile-text-rules';
import { type ProfileVisibility, isProfileVisibility } from '@/lib/users/profile-visibility';
import type { SignupPlatform } from '@/lib/users/signup-platform';

export type CreateProfileInput = {
  username?: string;
  displayName?: string;
  /**
   * ISO 3166-1 alpha-2, optional. Only the app asks for it here; the web
   * asks on the onboarding step after registration (`saveOnboardingProfile`),
   * which the app does not have.
   */
  country?: string;
  /**
   * `public` or `private`, optional; left out, the column's default
   * (`public`) applies. Only the app asks for it here: a member who registers
   * in the app may not know the web exists, let alone that it shows their
   * name. It goes into the same insert, so a member who chose private is
   * never public in between. The web asks nothing, being the site that shows
   * the name. An unknown value is `invalid_profile_visibility` rather than a
   * silent `public`, which would expose someone who asked not to be.
   */
  profileVisibility?: string;
  /**
   * The terms version the registration screen showed and the member ticked
   * their agreement to. Absent when the client showed no terms (app builds
   * that predate the consent step).
   */
  acceptedTermsVersion?: string;
};

export type CreateProfileOptions = {
  /**
   * Refuse to register without an acceptance of the current terms. The web
   * sets it; the mobile route does not, because app builds already in the
   * stores send no acceptance and must keep being able to register.
   */
  requireTermsAcceptance: boolean;
};

/**
 * Creates the signed-in user's profile with the chosen username — the step
 * that turns a provisional account into a confirmed one. Validation, the
 * name filters and the uniqueness race are all here; the caller has already
 * authenticated `userId` and applied the rate limit. Shared by the web's
 * `setUsername` action (cookie session) and the mobile API's
 * `POST /api/mobile/v1/username` (bearer token).
 *
 * `platform` is where the member is registering, recorded beside the profile
 * in `signup_platforms` for the admin pages; `null` (an app build that does
 * not say) records nothing rather than a guess.
 *
 * @design Registration is where the terms are first accepted
 * The version the screen showed (`acceptedTermsVersion`) is checked before
 * anything touches the database:
 *  - none sent, and `requireTermsAcceptance` → `terms_not_accepted`
 *  - a version other than {@link CURRENT_TERMS_VERSION} → with
 *    `requireTermsAcceptance`, `terms_version_mismatch` (a page loaded before
 *    a new version was deployed; the member reloads and reads the new one);
 *    without it, the profile is created and no acceptance is recorded, since
 *    recording a version the member never saw would be a false record
 *  - the current version → recorded in the same transaction as the profile,
 *    so a member never ends up with a profile and a lost acceptance, or an
 *    acceptance for a registration that failed on a taken username
 *
 * A member registered without an acceptance is asked on their next visit by
 * the consent prompt, and the write paths that publish content refuse until
 * they accept.
 */
export async function createProfileForUser(
  userId: string,
  input: CreateProfileInput,
  platform: SignupPlatform | null,
  options: CreateProfileOptions
): Promise<ActionResult> {
  const acceptedTermsVersion = input.acceptedTermsVersion;
  if (acceptedTermsVersion === undefined) {
    if (options.requireTermsAcceptance) return { error: 'terms_not_accepted' };
  } else if (acceptedTermsVersion !== CURRENT_TERMS_VERSION) {
    if (options.requireTermsAcceptance) return { error: 'terms_version_mismatch' };
  }
  const recordsTermsAcceptance = acceptedTermsVersion === CURRENT_TERMS_VERSION;

  const username = input.username?.trim();
  if (!username) {
    return { error: 'username_required' };
  }

  const displayName = input.displayName?.trim() || username;

  const validationError = validateUsername(username);
  if (validationError) {
    return { error: validationError };
  }

  if (isLameName(username)) {
    return { error: 'username_inappropriate' };
  }

  // The setup form caps this field with `maxLength`, which constrains typing
  // only, so the shared rules run here too. The fallback above means an
  // omitted display name is the username, which `validateUsername` has
  // already capped well below the display-name limit.
  const displayNameError = checkDisplayName(displayName, { isLameName });
  if (displayNameError) {
    return { error: displayNameError };
  }

  const country = readCountry(input.country);
  if (!country.ok) {
    return { error: 'invalid_country' };
  }

  let profileVisibility: ProfileVisibility | undefined;
  if (input.profileVisibility !== undefined) {
    if (!isProfileVisibility(input.profileVisibility)) {
      return { error: 'invalid_profile_visibility' };
    }
    profileVisibility = input.profileVisibility;
  }

  // Check if profile already exists (prevent double creation)
  if (await userHasProfile(userId)) {
    return { error: 'username_already_set' };
  }

  // Create profile with chosen username.
  // The DB UNIQUE constraint on username handles race conditions.
  // One transaction, so a username taken in the race leaves no platform row
  // or terms acceptance behind for a member who has no profile yet.
  try {
    await db.transaction(async (tx) => {
      await tx.insert(profiles).values({
        id: userId,
        username,
        displayName,
        ...(country.country ? { country: country.country } : {}),
        ...(profileVisibility ? { profileVisibility } : {}),
      });
      if (platform) {
        await tx.insert(signupPlatforms).values({ userId, platform });
      }
      if (recordsTermsAcceptance) {
        await recordTermsAcceptance(userId, acceptedTermsVersion, platform, tx);
      }
    });
  } catch (e) {
    if (isUniqueViolation(e)) {
      return { error: 'username_taken' };
    }
    throw e;
  }

  // `/u/[username]` caches its lookup per username, misses included, so a
  // crawler that walked this name while it was still free may hold a cached
  // `null` for it. Expire that entry now or the brand-new profile 404s for up
  // to an hour.
  expireProfileCache(username);

  return { success: true };
}
