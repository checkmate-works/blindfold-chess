import type { Locale } from '@blindfold-chess/types';

import { isLoopbackUrl } from '@/lib/loopback-host';

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'https://www.blindfold-chess.online'
).replace(/\/$/, '');
export const SITE_DOMAIN = (() => {
  try {
    return new URL(SITE_URL).hostname.replace(/^www\./, '');
  } catch {
    return 'blindfold-chess.online';
  }
})();
export const AUTHOR_NAME = 'CheckmateWorks';
/**
 * App Store ID of the iOS app (the digits after `id` in its App Store URL).
 * Emitted as `<meta name="apple-itunes-app">`, which makes Safari on iOS and
 * iPadOS draw its own Smart App Banner at the top of the page: "View" when
 * the app is not installed, "Open" when it is. Safari decides everything —
 * other browsers ignore the tag, so no device detection happens here, and
 * Safari itself remembers a visitor who dismissed the banner.
 *
 * Other iOS browsers (Chrome, in-app web views) ignore the tag; they get the
 * site's own app install banner (`@/lib/app-install-banner`) instead.
 */
export const IOS_APP_STORE_ID = '6837850874';

/**
 * The App Store page of the iOS app, for a page in this language.
 *
 * Where the badge and the QR code go. The URL carries the numeric ID only:
 * the name slug App Store URLs also accept follows the app's name whenever it
 * changes, and nothing here would notice.
 *
 * A Japanese page points at the Japanese storefront (`/jp/`). Every other
 * language gets the country-less URL, which the App Store resolves to the
 * storefront of whoever opens it — so a reader of the English, Spanish or
 * Brazilian Portuguese page lands on their own country's listing wherever
 * they are. Pinning one country instead (`/us/`) would send everyone else to
 * a storefront they cannot install from.
 */
export function iosAppStoreUrl(locale: Locale): string {
  return locale === 'ja'
    ? `https://apps.apple.com/jp/app/id${IOS_APP_STORE_ID}`
    : `https://apps.apple.com/app/id${IOS_APP_STORE_ID}`;
}

/*
 * Android app (Google Play), currently in closed testing.
 *
 * While the app is in closed testing, opening its Google Play listing
 * directly does not let anyone install it unless they are already a
 * registered tester. So the app install banner and the app download panel
 * send Android visitors to the testers page (`ANDROID_BETA_PATH`), which
 * walks them through joining the testers' Google Group, opting in, and then
 * installing — never straight to the store.
 *
 * There is deliberately no "released" flag switching between the two. A
 * flag would leave one side untested dead code at all times (the
 * after-release branch now, the testing branch after release). Instead, the
 * switch to the public release is done by deleting constants and following
 * the compile errors:
 *
 * 1. Delete `ANDROID_BETA_PATH`, `ANDROID_TESTERS_GROUP_URL` and
 *    `ANDROID_TESTING_OPT_IN_URL`.
 * 2. Replace every reference that no longer compiles — the Android variant
 *    of the app install banner and `AppDownloadPanel` — with a direct link to
 *    `ANDROID_PLAY_STORE_URL` (in the panel, a Google Play badge; Google's
 *    badge rules only allow it on a link to a listing people can actually
 *    install from, which is why it is not shown during testing).
 * 3. Delete the `[locale]/(public)/android-beta/` directory, its images
 *    in `public/images/android-beta/`, the `androidBeta` message namespace (and its entry in `i18n-namespaces.ts`),
 *    the `android-beta` entry in `src/lib/security/static-content-paths.ts`,
 *    the banner script's exclusion of `/android-beta`, the invitation
 *    modal in `[locale]/_components/android-beta-invite/` with its mount in
 *    `[locale]/layout.tsx`, and `src/lib/android-beta-invite/`.
 * 4. Change the banner's Android variant ID from `android-beta` to a new
 *    value, so that visitors who dismissed the testers banner still see the
 *    store banner once.
 */

/** Application ID of the Android app on Google Play. */
export const ANDROID_APP_PACKAGE = 'online.blindfoldchess.app';
/** The Google Play listing of the Android app. */
export const ANDROID_PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${ANDROID_APP_PACKAGE}`;
/** Google Group whose members are the closed test's testers (step 1). */
export const ANDROID_TESTERS_GROUP_URL = 'https://groups.google.com/g/shingan-chess-testers';
/** Google Play's opt-in page for the closed test (step 2). */
export const ANDROID_TESTING_OPT_IN_URL = `https://play.google.com/apps/testing/${ANDROID_APP_PACKAGE}`;
/**
 * Path segment of the Android testers page, without the locale prefix
 * (`/${locale}/${ANDROID_BETA_PATH}`). Deleting it is step 1 of the release
 * switch described above.
 */
export const ANDROID_BETA_PATH = 'android-beta';
/**
 * Opens the native app's settings screen, where a member turns on the daily
 * practice reminder. A custom-scheme link (the `scheme` in
 * `apps/mobile/app.json`; Expo Router maps the path `settings` to the
 * settings screen), because the app declares no Universal Links / App Links.
 *
 * It works only where the app is installed: on a phone without it, iOS
 * Safari shows "the address is invalid" and Android does nothing. So it is
 * offered only beside the install button, to members who say they already
 * have the app, never as the main action.
 */
export const MOBILE_APP_SETTINGS_URL = 'blindfold-chess://settings';
export const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
/**
 * True under `next dev`, and for a production build served from this machine
 * (`next build && next start` with a loopback `NEXT_PUBLIC_SITE_URL`). Decides
 * the `Secure` attribute of first-party cookies, which a plain-http origin
 * would otherwise refuse to store. The site URL is judged by its parsed host,
 * not by whether the string contains "localhost": see `isLoopbackHostname`.
 */
export const IS_LOCAL_DEV =
  process.env.NODE_ENV === 'development' || isLoopbackUrl(process.env.NEXT_PUBLIC_SITE_URL);

/**
 * Re-exported so the ~85 call sites that read the locale list from `@/config`
 * keep one import path, while the list itself lives in the shared package
 * the mobile app also reads. The identifier policy and the SEO reasoning
 * behind `pt-BR` are documented on the declaration there.
 */
export { SUPPORTED_LOCALES } from '@blindfold-chess/types';
export const DEFAULT_LOCALE = 'en';
export const LOCALE_COOKIE_NAME = 'NEXT_LOCALE';

// Shared with mobile; keep in sync with Supabase Dashboard: Authentication > Settings > Password > "Minimum password length"
export { MIN_PASSWORD_LENGTH } from '@blindfold-chess/features/account';

export const MAX_GAMES = 20;

/** Below this many remaining save slots, `/games` shows a low-slots warning. */
export const GAME_LIMIT_WARNING_THRESHOLD = 3;

export const GAME_UPDATED_EVENT = 'blindfold-chess:game-updated';
export const NOTIFICATIONS_READ_EVENT = 'blindfold-chess:notifications-read';

export function notifyGameListUpdated() {
  window.dispatchEvent(new CustomEvent(GAME_UPDATED_EVENT));
}

export function notifyNotificationsRead() {
  window.dispatchEvent(new CustomEvent(NOTIFICATIONS_READ_EVENT));
}
