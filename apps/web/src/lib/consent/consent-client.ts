'use client';

import { CONSENT_REOPENED_ATTRIBUTE } from './consent-bootstrap-script';
import {
  CONSENT_ATTRIBUTE,
  type ConsentDecision,
  consentCookieAssignment,
  isConsentDecision,
  readConsentDecision,
} from './consent-cookie';
import { CONSENT_CHANGED_EVENT } from './consent-events';
import {
  CONSENT_REGIME_ATTRIBUTE,
  type ConsentRegime,
  analyticsAllowed,
  consentRegimeOfTimeZone,
} from './consent-regime';
import { reloadPage } from './reload-page';

/**
 * The decision currently in force, read off `<html data-consent>`.
 *
 * The attribute, not the cookie, is what callers ask: the `<head>` bootstrap
 * script has already parsed the cookie by the time any of this runs, and every
 * later write goes through this module and updates both. Reading the attribute
 * keeps the "is Google Analytics allowed?" question a single DOM access.
 */
export function currentConsentDecision(): ConsentDecision | null {
  if (typeof document === 'undefined') return null;
  const value = document.documentElement.getAttribute(CONSENT_ATTRIBUTE);
  return value !== null && isConsentDecision(value) ? value : null;
}

/**
 * The regime in force, read off `<html data-consent-regime>`, which the
 * `<head>` bootstrap script derived from the browser's time zone. No
 * attribute is `opt_in`.
 */
export function currentConsentRegime(): ConsentRegime {
  if (typeof document === 'undefined') return 'opt_in';
  return document.documentElement.getAttribute(CONSENT_REGIME_ATTRIBUTE) === 'opt_out'
    ? 'opt_out'
    : 'opt_in';
}

/**
 * Whether the banner is on screen: the visitor has not answered, or has
 * brought it back through "Cookie settings". For anything else that wants the
 * visitor's attention and should wait its turn.
 */
export function isConsentBannerOpen(): boolean {
  return (
    currentConsentDecision() === null ||
    document.documentElement.hasAttribute(CONSENT_REOPENED_ATTRIBUTE)
  );
}

/** Whether Google Analytics may run in this document right now. */
export function isAnalyticsAllowed(): boolean {
  return analyticsAllowed(currentConsentRegime(), currentConsentDecision());
}

/** The regime of this browser's time zone; `opt_in` when it cannot be read. */
function detectConsentRegime(): ConsentRegime {
  try {
    return consentRegimeOfTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return 'opt_in';
  }
}

/**
 * Record the visitor's answer: persist it, reflect it on `<html>` (which both
 * hides the banner through the layout's CSS rule and sets the gate in
 * `GoogleScripts`), tell the listeners, and have the server count it.
 *
 * Agreeing reloads nothing: Google Analytics mounts on the spot, which is the
 * point of routing the decision through an attribute rather than a server
 * round trip.
 *
 * Refusing while analytics were allowed (a notice-only visitor turning them
 * off, or someone changing an earlier yes through "Cookie settings") reloads
 * the page. Unmounting `<GoogleAnalytics>` removes the `<script>` element but
 * not the `gtag.js` global it already installed, so without a fresh document
 * the page would keep reporting to Google after the visitor said no. The
 * cookies Google Analytics set are erased first, so the refusal also ends the
 * identifier they carried.
 */
export function recordConsent(decision: ConsentDecision): void {
  const wasAllowed = isAnalyticsAllowed();
  const regime = currentConsentRegime();
  document.cookie = consentCookieAssignment(decision);
  document.documentElement.setAttribute(CONSENT_ATTRIBUTE, decision);
  document.documentElement.removeAttribute(CONSENT_REOPENED_ATTRIBUTE);
  window.dispatchEvent(new CustomEvent(CONSENT_CHANGED_EVENT));
  report(regime, decision);
  if (decision === 'denied' && wasAllowed) {
    eraseAnalyticsCookies();
    reloadPage();
  }
}

/**
 * Expire Google Analytics' cookies (`_ga`, `_ga_<measurement id>`).
 *
 * gtag.js sets them on the registrable domain by default, and a cookie is
 * only expired by an assignment naming the domain it was set with, which
 * script cannot read back. So each name is expired without a domain and on
 * every parent of the current host name; the assignments that match nothing
 * are ignored by the browser.
 */
function eraseAnalyticsCookies(): void {
  const names = document.cookie
    .split('; ')
    .map((pair) => pair.split('=')[0])
    .filter((name) => /^_ga(?:_|$)/.test(name));
  const labels = window.location.hostname.split('.');
  const domains = labels.slice(0, -1).map((_, i) => `; domain=.${labels.slice(i).join('.')}`);
  for (const name of names) {
    for (const domain of ['', ...domains]) {
      document.cookie = `${name}=; path=/; max-age=0${domain}`;
    }
  }
}

/**
 * Add one event of the banner to the site's daily totals
 * (`POST /api/consent`), for the consent figures on the admin dashboard.
 *
 * A beacon, because it outlives the page (many visitors answer and navigate at
 * once, and a refusal may reload) and nothing here waits for the outcome: a
 * lost count costs one event in a statistic. The method is missing in browsers
 * that turn beacons off, and an answer that cannot be counted must still take
 * effect, so it is called last and only where it exists.
 */
function report(regime: ConsentRegime, event: ConsentDecision | 'shown'): void {
  navigator.sendBeacon?.('/api/consent', `${regime}:${event}`);
}

/**
 * Property set on `window` once this document's view of the banner has been
 * counted. On `window` rather than in a module variable so that it lives
 * exactly as long as the document does.
 */
export const CONSENT_VIEW_COUNTED_KEY = '__bfcConsentViewCounted';

/**
 * Count that the banner was put in front of a visitor who has not answered.
 * This is what the answers are a share of: without it, the visitors who leave
 * the banner alone are invisible.
 *
 * Once per document, kept in memory: client-side navigations and the
 * remounts of `<html>` do not count again, a full page load does. So it
 * counts page loads that showed the banner, not people. Remembering a visitor
 * across loads would take a cookie or storage entry written before they have
 * answered, for a purpose they have not agreed to.
 *
 * A banner brought back through "Cookie settings" is not counted: that
 * visitor has an answer in force.
 */
export function reportBannerShown(): void {
  const counted = window as unknown as Record<string, unknown>;
  if (counted[CONSENT_VIEW_COUNTED_KEY] || currentConsentDecision() !== null) return;
  counted[CONSENT_VIEW_COUNTED_KEY] = true;
  report(currentConsentRegime(), 'shown');
}

/**
 * Re-derive `<html data-consent>` from the cookie and fix the attribute up
 * when the two disagree.
 *
 * The `<head>` bootstrap script sets the attribute exactly once, while the
 * document is parsed. React 19 treats `<html>` as a singleton it takes over
 * rather than creates, and whenever it mounts that element on the client
 * without hydrating it, React first strips every attribute the element
 * carries and only then applies its own props (`lang`, `data-scroll-behavior`
 * and the rest). Two things make it mount `<html>` that way on a page whose
 * bootstrap has long since run:
 *
 * - a navigation that only changes the `[locale]` value. Next keeps that
 *   client-side — a different value of the same dynamic segment is not a
 *   different root layout to its router — but the layout is keyed on the
 *   value, so the whole tree under it, `<html>` included, unmounts and
 *   remounts;
 * - a hydration mismatch outside every Suspense boundary, after which React
 *   throws the server DOM away and renders the root again on the client. In
 *   production this is silent: no console output, only Sentry.
 *
 * `data-consent` is not a React prop, so after either one it is gone: the
 * CSS hide rule stops matching, the banner is back, and `GoogleScripts` reads
 * "no answer" — while the cookie is exactly where it was. The cookie is what
 * this reads back.
 *
 * `data-consent-regime` is lost the same way and is put back the same way,
 * from the time zone it was derived from.
 *
 * Listeners are told only when an attribute actually changed, so on an
 * ordinary page load, where the bootstrap already did the work, this is one
 * cookie read and nothing else.
 */
export function syncConsentAttribute(): void {
  const stored = readConsentDecision(document.cookie);
  const regime = detectConsentRegime();
  if (stored === currentConsentDecision() && regime === currentConsentRegime()) return;
  const html = document.documentElement;
  if (stored) html.setAttribute(CONSENT_ATTRIBUTE, stored);
  else html.removeAttribute(CONSENT_ATTRIBUTE);
  if (regime === 'opt_out') html.setAttribute(CONSENT_REGIME_ATTRIBUTE, regime);
  else html.removeAttribute(CONSENT_REGIME_ATTRIBUTE);
  window.dispatchEvent(new CustomEvent(CONSENT_CHANGED_EVENT));
}

/**
 * Bring the banner back so the visitor can change their answer: the footer's
 * "Cookie settings" entry point.
 *
 * The stored answer is left in force until they press a button. Erasing it
 * instead would, for a notice-only visitor who had turned analytics off,
 * start measuring them again at the moment they open the settings.
 *
 * Not persisted: a page load, or a remount of `<html>`, closes the banner
 * again with the answer unchanged.
 */
export function reopenConsentBanner(): void {
  document.documentElement.setAttribute(CONSENT_REOPENED_ATTRIBUTE, '');
}
