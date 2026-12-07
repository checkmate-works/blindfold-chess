/**
 * The messages browsers give the `TypeError` a `fetch()` rejects with, or its
 * response body errors with, when the request failed below HTTP: the
 * connection dropped, the device went offline, or the browser cancelled the
 * load. The text is fixed per engine, not per request, which is why it can be
 * matched exactly.
 *
 * - `Load failed` — WebKit (Safari, and every browser on iOS), for the request
 *   and for its body. WebKit also cancels a document's in-flight loads as soon
 *   as a navigation away from it starts, so a hard navigation fired while a
 *   response is still streaming produces this too.
 * - `Failed to fetch` — Chromium, when the request itself fails.
 * - `network error` — Chromium, when the response body fails mid-stream.
 * - `NetworkError when attempting to fetch resource.` — Firefox.
 */
const FETCH_NETWORK_FAILURE_MESSAGES: ReadonlySet<string> = new Set([
  'Load failed',
  'Failed to fetch',
  'network error',
  'NetworkError when attempting to fetch resource.',
]);

/**
 * Whether `error` is a browser's report that a `fetch()` (or the body it was
 * streaming) failed at the network level, as opposed to an error our code or
 * the server raised.
 *
 * Such an error carries no stack and does not say which request failed; what
 * it does say is that this attempt did not get through, and that the same
 * request may well succeed if tried again.
 */
export function isFetchNetworkFailure(error: unknown): boolean {
  return error instanceof TypeError && FETCH_NETWORK_FAILURE_MESSAGES.has(error.message);
}
