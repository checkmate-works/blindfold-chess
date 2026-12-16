/**
 * Where a challenge attempt was started (`challenge_attempts.platform`).
 *
 * The design, including the options not taken, is the `@design platform`
 * section on `challengeAttempts` in `@/lib/db/schema/rankings`. This module
 * holds the vocabulary and the one place a mobile API request is turned into
 * a value of it.
 */
import { APP_PLATFORM_HEADER, SIGNUP_PLATFORMS } from '@/lib/users/signup-platform';

/**
 * What a start can be recorded as: the web app, the iOS or Android app, or
 * the app without a usable `X-App-Platform` header (`app_unknown`).
 */
export const CHALLENGE_ENTRY_PLATFORMS = [...SIGNUP_PLATFORMS, 'app_unknown'] as const;

export type ChallengeEntryPlatform = (typeof CHALLENGE_ENTRY_PLATFORMS)[number];

/**
 * Every value the column holds: the entry platforms, and `untracked` for
 * rows written by code that did not record the platform. Only the database
 * writes `untracked` (the migration's backfill and the column DEFAULT).
 */
export const CHALLENGE_ATTEMPT_PLATFORMS = [...CHALLENGE_ENTRY_PLATFORMS, 'untracked'] as const;

export type ChallengeAttemptPlatform = (typeof CHALLENGE_ATTEMPT_PLATFORMS)[number];

/**
 * The platform of a challenge started through the mobile API.
 *
 * Never refuses: a request without the header (app versions before 1.1.0) or
 * with a value other than `ios` / `android` (the react-native-web preview
 * sends `web`) is still the app, and is recorded as `app_unknown` rather
 * than dropped or guessed.
 */
export function challengeAppPlatformOf(request: Request): Exclude<ChallengeEntryPlatform, 'web'> {
  const value = request.headers.get(APP_PLATFORM_HEADER);
  return value === 'ios' || value === 'android' ? value : 'app_unknown';
}
