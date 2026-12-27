import { CONSENT_ATTRIBUTE, CONSENT_COOKIE_NAME, CONSENT_SCHEMA_VERSION } from './consent-cookie';
import {
  CONSENT_REGIME_ATTRIBUTE,
  OPT_IN_ZONES_OUTSIDE_EUROPE,
  OPT_OUT_ZONE_AREAS,
} from './consent-regime';

/**
 * Source text of the consent no-flash bootstrap script rendered by
 * `ConsentBootstrapScript.tsx`.
 *
 * Kept in a plain module so the CSP layer can allow these exact bytes via a
 * `'sha256-...'` source expression (`@/lib/security/inline-script-hashes.ts`)
 * instead of a per-request nonce — a nonce read would force dynamic rendering
 * on every page, and the banner is mounted in every root layout. A unit test
 * next to the hash constants recomputes the digest from this export, so edits
 * here fail the suite until the hash is updated.
 *
 * It re-implements the cookie match from `./consent-cookie.ts` rather than
 * importing it: the script is a string injected into `<head>`, so it can
 * reference nothing outside itself. The constants it interpolates are the
 * shared ones, which is what keeps the two readings of the cookie in step.
 *
 * Two things are decided here, each before first paint:
 *
 * - The regime, from the browser's time zone (`./consent-regime.ts` has the
 *   rule and why the zone decides). Only `opt_out` is written; a zone that
 *   cannot be read leaves `<html>` without the attribute, which is `opt_in`.
 *   It has its own `try` so that a browser without `Intl` still gets its
 *   stored answer applied.
 * - The stored answer. Only a value carrying the current schema version sets
 *   the attribute. Anything else (no cookie, an older version, junk) leaves
 *   `<html>` without it, which is the state that shows the banner.
 */
export const CONSENT_BOOTSTRAP_SCRIPT = `(function(){var d=document.documentElement;try{var z=Intl.DateTimeFormat().resolvedOptions().timeZone;if(z&&/^(?:${OPT_OUT_ZONE_AREAS.join('|')})\\//.test(z)&&${JSON.stringify(OPT_IN_ZONES_OUTSIDE_EUROPE)}.indexOf(z)<0){d.setAttribute('${CONSENT_REGIME_ATTRIBUTE}','opt_out');}}catch(e){}try{var m=document.cookie.match(/(?:^|; )${CONSENT_COOKIE_NAME}=([^;]*)/);if(!m)return;var p=decodeURIComponent(m[1]).split(':');if(p[0]!=='${CONSENT_SCHEMA_VERSION}')return;if(p[1]==='granted'||p[1]==='denied'){d.setAttribute('${CONSENT_ATTRIBUTE}',p[1]);}}catch(e){}})();`;

/** Class the banner element carries, and the hide rule's only hook. */
export const CONSENT_BANNER_CLASS = 'consent-banner';

/** Class of the banner's wording and buttons for the `opt_in` regime. */
export const CONSENT_ASK_CLASS = 'consent-ask';

/** Class of the banner's wording and buttons for the `opt_out` regime. */
export const CONSENT_NOTICE_CLASS = 'consent-notice';

/**
 * Present on `<html>` while the footer's "Cookie settings" has brought the
 * banner back for a visitor who already answered. Their answer stays in
 * force meanwhile; see `reopenConsentBanner`.
 */
export const CONSENT_REOPENED_ATTRIBUTE = 'data-consent-reopened';

/**
 * The CSS that keeps the banner out of sight once a decision exists, and
 * shows only the wording of the visitor's regime.
 *
 * Inlined into each root layout's `<style>` in `<head>` rather than living in
 * `globals.css`, so it is render-blocking with the document and applies before
 * the first paint even on a cold cache — an external stylesheet would arrive
 * after the banner had already been painted, which is the flash this pattern
 * exists to prevent. Both root layouts embed the same string from here, since
 * a rule that drifted between them would hide the banner on one tree only.
 *
 * The first selector matches the attribute's presence, not its value:
 * `granted` and `denied` both mean "already answered", and the difference
 * between them is `GoogleScripts`' business, not the banner's.
 *
 * Both wordings are in the server-rendered HTML, because the server does not
 * know the regime. The second rule hides the one that does not apply, and
 * hides rather than shows so that neither wording's own `display` is
 * overridden.
 */
export const CONSENT_BANNER_HIDE_CSS =
  `html[${CONSENT_ATTRIBUTE}]:not([${CONSENT_REOPENED_ATTRIBUTE}]) .${CONSENT_BANNER_CLASS}{display:none!important;}` +
  `html[${CONSENT_REGIME_ATTRIBUTE}="opt_out"] .${CONSENT_ASK_CLASS},html:not([${CONSENT_REGIME_ATTRIBUTE}="opt_out"]) .${CONSENT_NOTICE_CLASS}{display:none!important;}`;
