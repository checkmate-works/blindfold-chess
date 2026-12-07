/**
 * Predicates the browser `beforeSend` hook (`src/instrumentation-client.ts`)
 * uses to drop events that are noise rather than bugs in this app.
 *
 * They match on the event after the SDK's integrations have run, which is what
 * `beforeSend` receives. Two consequences: a mechanism type is the SDK's
 * current spelling, and every same-origin frame filename has already been
 * rewritten from `https://<host>/<path>` to `app:///<path>` by
 * `@sentry/nextjs`'s client normalization integration.
 */

/**
 * The subset of a Sentry event these predicates read. Declared structurally
 * rather than imported from `@sentry/nextjs` so the module stays
 * dependency-free and its tests can hand it plain objects. Mirrors `./scrub`.
 */
type ClientEvent = {
  exception?: {
    values?: Array<{
      mechanism?: { type?: string };
      stacktrace?: { frames?: Array<{ filename?: string }> };
    }>;
  };
};

/**
 * A promise rejection with no reason at all, fired while WebKit tears down a
 * page.
 *
 * WebKit rejects the promises of in-flight requests when a document is
 * discarded, and does so with no reason — so the global `unhandledrejection`
 * handler sees `event.reason === undefined` and Sentry reports
 * `Non-Error promise rejection captured with value: undefined` with no
 * stacktrace and nothing to act on. Chrome and Firefox drop those promises
 * silently instead, which is why the issue is WebKit-exclusive. The most
 * frequent trigger is the landing page's "Get Started" CTA, which crosses from
 * the `(landing)` root layout into the `[locale]` one and so navigates as an
 * MPA (a real unload) with GA `/g/collect` and RSC prefetches still in flight.
 *
 * Both conditions are required. Matching on the mechanism keeps a future
 * `captureException(undefined)` from our own code visible, and the strict
 * `undefined` check keeps `Promise.reject(null)` — a shape we do not currently
 * produce, and would want to see if we started — reportable.
 *
 * The mechanism is matched by suffix. The filter used to compare it exactly
 * against `onunhandledrejection`, but `@sentry/browser` (10.67 when this was
 * written) reports `auto.browser.global_handlers.onunhandledrejection`, so the
 * exact comparison silently matched nothing; the suffix covers both spellings.
 *
 * Observed as BLINDFOLD-CHESS-WEB-29: 17/17 events on Mobile Safari / Chrome iOS /
 * WKWebView / macOS Safari, every one of them fired within a second of a
 * `ui.click` breadcrumb on a navigation control, zero users impacted.
 */
export function isReasonlessTeardownRejection(
  event: ClientEvent,
  originalException: unknown
): boolean {
  const mechanismType = event.exception?.values?.[0]?.mechanism?.type;
  return (
    originalException === undefined &&
    typeof mechanismType === 'string' &&
    mechanismType.endsWith('onunhandledrejection')
  );
}

/**
 * Same-origin script paths this app never serves, whose scripts are injected
 * into the page by something else. An event whose every frame lies under one
 * of them is not ours to fix.
 *
 * - `/executors/` — numbered `executors/<n>.js` scripts an automated browser
 *   agent injects into the pages it drives. One such session produced 299
 *   `Cannot read properties of undefined (reading 'M_ID')` rejections across
 *   nine practice pages in twelve minutes, every frame in `executors/200.js`
 *   and no frame in the app's bundle (BLINDFOLD-CHESS-WEB-6T).
 *
 * Kept as an explicit list rather than "anything outside `/_next/`": the
 * Stockfish worker script is served from `/stockfish.js`, and errors from the
 * inline bootstrap scripts carry the page URL as their filename — both are
 * ours and must stay reportable.
 */
const FOREIGN_SCRIPT_PREFIXES = ['app:///executors/'] as const;

/**
 * Whether every stack frame of the event comes from a script this app does not
 * serve (see `FOREIGN_SCRIPT_PREFIXES`). An event with no frames at all is
 * kept: with nothing to attribute it to, it may well be ours.
 */
export function isForeignInjectedScriptEvent(event: ClientEvent): boolean {
  const frames = (event.exception?.values ?? []).flatMap((value) => value.stacktrace?.frames ?? []);
  if (frames.length === 0) return false;
  return frames.every((frame) =>
    FOREIGN_SCRIPT_PREFIXES.some((prefix) => frame.filename?.startsWith(prefix) ?? false)
  );
}
