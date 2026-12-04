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
 * Other iOS browsers (Chrome, in-app web views) show nothing; reaching them
 * would take a banner of our own.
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
