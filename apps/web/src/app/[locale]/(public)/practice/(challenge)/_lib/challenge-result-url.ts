/**
 * Builds the URL a finished challenge redirects to:
 * `/<locale>/practice/<slug>/result?<params>`.
 *
 * Owns the shape of the URL only. What goes into the query string — which
 * parameters, in what order, whether one is present at all — stays with each
 * challenge screen, because every screen hands its result page different data
 * (route-planner its per-problem log and pieces, diagonal-quiz an encoded
 * answer list, coordinate-quiz the board orientation, …). A screen that sends a
 * parameter only sometimes builds `params` conditionally rather than this
 * function growing option flags.
 *
 * A plain function, not a `useChallengeResultUrl` hook: each screen memoizes
 * the URL with its own dependency list, and nothing here needs React.
 *
 * `params` is written to the query string in insertion order (object key
 * order — which JavaScript reorders only for integer-like keys, so parameter
 * names must stay non-numeric), and a number is
 * stringified with `String()` (identical to `.toString()` for numbers). The
 * result pages read these parameters by name, so the output must stay
 * byte-for-byte what the screens used to assemble by hand. Values go through
 * `URLSearchParams`, which applies form encoding; a caller that pre-encodes a
 * value (e.g. `encodeURIComponent(JSON.stringify(...))`) gets it encoded
 * twice, exactly as before.
 */
export function challengeResultUrl(
  locale: string,
  slug: string,
  params: Record<string, string | number>
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    search.set(key, String(value));
  }
  return `/${locale}/practice/${slug}/result?${search.toString()}`;
}
