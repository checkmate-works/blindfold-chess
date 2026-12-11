/**
 * Which native app a visitor's device can install: `ios` (App Store),
 * `android` (Google Play, through the testers page while the app is in
 * closed testing), or `other` (a desktop, or a device that could not be told
 * apart).
 */
export type AppPlatform = 'ios' | 'android' | 'other';

/**
 * Tell the platform from a `User-Agent` header, on the server.
 *
 * Same tokens as the app install banner's bootstrap script
 * (`@/lib/app-install-banner/app-install-banner-script`), minus the one thing
 * a server cannot see: iPadOS Safari sends a desktop Mac User-Agent by
 * default, and only `navigator.maxTouchPoints` in the browser tells it from a
 * real Mac. Such an iPad is therefore `other`. That is the safe side to be
 * wrong on: whoever renders `other` offers every way to the app (the App
 * Store badge among them), while a Mac taken for an iPad would be offered
 * only an App Store page it cannot install from.
 *
 * Android is checked first: no Android browser claims to be an iPhone, but
 * the reverse cannot be ruled out for every in-app browser.
 */
export function detectAppPlatform(userAgent: string | null | undefined): AppPlatform {
  if (!userAgent) {
    return 'other';
  }
  if (/Android/.test(userAgent)) {
    return 'android';
  }
  if (/iPhone|iPad|iPod/.test(userAgent)) {
    return 'ios';
  }
  return 'other';
}

/**
 * Tell the platform in the browser, where the one case the server cannot see
 * is visible: iPadOS Safari sends a desktop Mac User-Agent, and only touch
 * support (`maxTouchPoints > 1`, which no Mac reports) gives it away. The
 * same test as the app install banner's bootstrap script.
 *
 * @param nav - `window.navigator`, or the two fields of it this reads
 */
export function detectBrowserAppPlatform(
  nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>,
): AppPlatform {
  const platform = detectAppPlatform(nav.userAgent);
  if (platform === 'other' && /Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1) {
    return 'ios';
  }
  return platform;
}
