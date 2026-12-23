/**
 * Where a logged activity came from, kept as `platform` in
 * `user_activity_log.metadata`.
 *
 * @design Read from the request, not passed by the caller
 * The writers shared by the web and the app (likes, follows, blocks, avatars)
 * log deep below the route that knows who is calling. A parameter would have
 * to be threaded through each of them, and one forgotten caller would record
 * the app as the web. `logActivityEvent` reads the current request instead,
 * so every entry gets the platform, those of future call sites included.
 *
 * @design In `metadata`, not in a column
 * The platform only labels and filters the admin's page, so it needs no
 * migration. Entries from before it was recorded have no `platform` key;
 * nothing tells which platform they came from, so they are not backfilled.
 */
import { headers } from 'next/headers';

import { APP_PLATFORM_HEADER, SIGNUP_PLATFORMS } from './signup-platform';

/**
 * The web app, the iOS or Android app, or the app without a usable
 * `X-App-Platform` header (`app_unknown`: a build from before the header
 * existed, or the react-native-web preview, which sends `web`).
 */
export const ACTIVITY_PLATFORMS = [...SIGNUP_PLATFORMS, 'app_unknown'] as const;

export type ActivityPlatform = (typeof ACTIVITY_PLATFORMS)[number];

/** The `metadata` key the platform is kept under. */
export const ACTIVITY_PLATFORM_KEY = 'platform';

export function isActivityPlatform(value: unknown): value is ActivityPlatform {
  return ACTIVITY_PLATFORMS.some((platform) => platform === value);
}

/**
 * The platform a request with these headers came from. The app is told by
 * its `X-App-Platform` header or, for builds that send none, by its bearer
 * token: the web signs its requests with cookies only.
 */
export function activityPlatformOf(requestHeaders: Pick<Headers, 'get'>): ActivityPlatform {
  const named = requestHeaders.get(APP_PLATFORM_HEADER);
  if (named === 'ios' || named === 'android') return named;
  const fromApp = named !== null || /^Bearer\s/i.test(requestHeaders.get('authorization') ?? '');
  return fromApp ? 'app_unknown' : 'web';
}

/** {@link activityPlatformOf} the current request; `null` outside of one (a script). */
export async function currentActivityPlatform(): Promise<ActivityPlatform | null> {
  try {
    return activityPlatformOf(await headers());
  } catch {
    return null;
  }
}
