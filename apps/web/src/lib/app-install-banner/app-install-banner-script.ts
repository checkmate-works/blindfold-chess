/**
 * App install banner: the no-flash bootstrap that decides, before first
 * paint, whether this visitor sees the banner at the top of the page and
 * which variant (App Store or Android testers page).
 *
 * ## How it is shown
 *
 * The banner sits in the normal flow at the very top of `<body>`. Both
 * variants are always in the server HTML, hidden by default; the synchronous
 * inline script below (in `<head>`) flags
 * `<html data-app-install="ios|android-beta">`, and the inline `<style>` rule
 * `APP_INSTALL_BANNER_CSS` displays only the matching variant. This is the
 * same no-flash arrangement as the consent banner and the ad-hide flag, for
 * the same reasons:
 *
 * - The `[locale]` tree is prerendered (SSG/ISR). Choosing the variant on the
 *   server would mean reading the User-Agent through `headers()`, which turns
 *   every route in the tree dynamic.
 * - Inserting the banner from React after hydration pushes the page down on
 *   every visit — a layout shift on each Android Chrome page view, which is
 *   exactly the population Chrome's field data (CrUX) measures.
 * - A `position: fixed` card at the bottom costs no layout shift, and was
 *   rejected because it would overlap the practice and game screens' bottom
 *   input, the mobile tab bar and the consent banner.
 *
 * ## Who sees which variant
 *
 * - A User-Agent containing `Android` gets `android-beta`, except on the
 *   testers page itself (a path ending in `/android-beta`, trailing slash
 *   allowed), where the banner would be a link to the page being read.
 * - `iPhone` / `iPad` / `iPod`, or `Macintosh` with
 *   `navigator.maxTouchPoints > 1` (iPadOS Safari sends a desktop Mac UA by
 *   default; a real Mac reports 0 touch points), is iOS. Among those, a UA
 *   that carries both `Version/` and `Safari/` and none of the known other
 *   browsers' or in-app browsers' tokens (Chrome, Firefox, Edge, Opera,
 *   DuckDuckGo, the Google app, LINE, Facebook, Instagram) is taken to be
 *   Safari and gets nothing: Safari shows its own Smart App Banner from the
 *   `apple-itunes-app` meta tag, and two banners for the same app is the
 *   worse outcome. Every other iOS browser gets `ios`.
 * - An unknown iOS browser that mimics Safari's UA is therefore treated as
 *   Safari. That is deliberate: guessing wrong that way costs "no banner"
 *   (the footer's app download panel is still there), while guessing wrong
 *   the other way costs a doubled banner. `SFSafariViewController` sends a UA
 *   identical to Safari's, cannot be told apart, and gets no banner — a known
 *   limit, not a bug.
 * - Everyone else (desktop) gets nothing.
 *
 * ## Dismissal
 *
 * Closing the banner stores the closed variant's ID in `localStorage` under
 * `APP_INSTALL_DISMISSED_KEY`, with no expiry. Not a cookie: the server never
 * reads it, so there is no reason to send it with every request. The value
 * is the variant ID rather than a flag so that changing a variant's ID (the
 * Android one, when the app leaves closed testing for the public store) shows
 * the new banner once to people who closed the old one. Where `localStorage`
 * throws (some private modes, blocked storage) the script shows nothing: a
 * dismissal that cannot be saved would bring the banner back on every page,
 * the same call the consent banner makes for blocked cookies.
 *
 * ## Known gap: `<html>` remounts
 *
 * React 19 drops attributes a script set on `<html>` when it remounts the
 * element on a client navigation (switching languages, for one), so the
 * banner stays hidden until the next full page load. That is accepted, and
 * there is no re-sync component like `ConsentAttributeSync`: for consent, a
 * lost attribute re-shows the banner by mistake and confuses the analytics
 * gate, so it has to be put back; here a lost attribute only means the
 * banner is briefly absent, which harms nothing.
 *
 * ## CSP
 *
 * The script is a build-time constant so the CSP can allow these exact bytes
 * by hash (`APP_INSTALL_BOOTSTRAP_HASH` in `@/lib/security/inline-script-hashes`)
 * instead of a per-request nonce, whose `headers()` read would break static
 * generation. Change one character here and the hash test fails until the
 * constant is updated. The script is self-contained text injected into
 * `<head>`, so it references nothing outside itself; the constants it
 * interpolates are the exported ones, which keeps the script, the CSS and
 * `dismissAppInstallBanner` agreeing on names.
 */
import { ANDROID_BETA_PATH } from '@/config';

import { localStorageAdapter } from '@/lib/persistent-settings/local-storage-adapter';

/** Attribute on `<html>` that names the variant to show. */
export const APP_INSTALL_ATTRIBUTE = 'data-app-install';

/** Class every banner variant carries, and the CSS rules' hook. */
export const APP_INSTALL_BANNER_CLASS = 'app-install-banner';

/** `localStorage` key holding the ID of the variant the visitor closed. */
export const APP_INSTALL_DISMISSED_KEY = 'bfc_app_banner_dismissed';

/**
 * Banner variant IDs: the value of `data-app-install`, of each banner's
 * `data-variant`, and of the stored dismissal. When the Android app goes
 * public, change `android` to a new ID so the store banner reaches people who
 * closed the testers banner.
 */
export const APP_INSTALL_VARIANTS = {
  ios: 'ios',
  android: 'android-beta',
} as const;

export type AppInstallVariant = (typeof APP_INSTALL_VARIANTS)[keyof typeof APP_INSTALL_VARIANTS];

/**
 * Source text of the bootstrap script rendered by
 * `AppInstallBootstrapScript.tsx`. The regular expressions are written with
 * doubled backslashes because this is a template literal: `\\/` here is `\/`
 * in the shipped script.
 */
export const APP_INSTALL_BOOTSTRAP_SCRIPT = `(function(){try{var u=navigator.userAgent,v=null;if(/Android/.test(u)){if(/\\/${ANDROID_BETA_PATH}\\/?$/.test(location.pathname))return;v='${APP_INSTALL_VARIANTS.android}';}else if(/iPhone|iPad|iPod/.test(u)||(/Macintosh/.test(u)&&navigator.maxTouchPoints>1)){if(/Version\\//.test(u)&&/Safari\\//.test(u)&&!/CriOS|FxiOS|EdgiOS|OPiOS|OPT\\/|Ddg\\/|DuckDuckGo|GSA\\/|Line\\/|FBAN|FBAV|FB_IAB|Instagram/.test(u))return;v='${APP_INSTALL_VARIANTS.ios}';}if(!v)return;if(localStorage.getItem('${APP_INSTALL_DISMISSED_KEY}')===v)return;document.documentElement.setAttribute('${APP_INSTALL_ATTRIBUTE}',v);}catch(e){}})();`;

/**
 * CSS that hides every banner variant and displays the one `<html>` names.
 *
 * Inlined into each root layout's `<style>` in `<head>` rather than living in
 * `globals.css`, so it is render-blocking with the document and applies
 * before the first paint even on a cold cache. The banner element itself
 * must not carry a Tailwind display utility (`flex`, `block`): that would
 * compete with these rules; lay out an inner element instead.
 */
export const APP_INSTALL_BANNER_CSS = [
  `.${APP_INSTALL_BANNER_CLASS}{display:none;}`,
  ...Object.values(APP_INSTALL_VARIANTS).map(
    (id) =>
      `html[${APP_INSTALL_ATTRIBUTE}='${id}'] .${APP_INSTALL_BANNER_CLASS}[data-variant='${id}']{display:block;}`
  ),
].join('');

/**
 * Close the banner: remember the variant so the bootstrap script skips it on
 * later page loads, and drop the attribute so the CSS hides it now. The
 * attribute goes even when storage throws, so the click always works on the
 * page at hand.
 */
export function dismissAppInstallBanner(variant: AppInstallVariant): void {
  // A refused write is ignored: the banner still closes, it just is not remembered.
  localStorageAdapter.set(APP_INSTALL_DISMISSED_KEY, variant);
  document.documentElement.removeAttribute(APP_INSTALL_ATTRIBUTE);
}
