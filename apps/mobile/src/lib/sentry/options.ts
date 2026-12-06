/**
 * The build-dependent part of the app's Sentry setup, kept apart from
 * `@sentry/react-native` so it can be tested without a native runtime.
 */

/**
 * Share of navigations and API calls recorded as traces. Errors are never
 * sampled: every one is sent. A fifth is enough to see which screens and
 * requests are slow on real devices without spending the trace quota on
 * every session.
 */
export const TRACES_SAMPLE_RATE = 0.2;

export type SentryBuildOptions = {
  readonly dsn: string | undefined;
  readonly enabled: boolean;
  readonly tracesSampleRate: number;
  /**
   * Hosts that receive the `sentry-trace` and `baggage` headers that tie a
   * request to the trace of the screen that made it.
   */
  readonly tracePropagationTargets: readonly string[];
};

/**
 * Derive the options that depend on how the app was built.
 *
 * @param env.dsn - `EXPO_PUBLIC_SENTRY_DSN`. A build without it sends
 *   nothing, so local and contributor builds need no Sentry project.
 * @param env.enableInDev - `EXPO_PUBLIC_SENTRY_ENABLE_DEV`. Development builds
 *   send nothing by default: Metro already shows every error with its source,
 *   and a developer's crashes would bury real ones. Set it to `1` to check
 *   the setup from a development build.
 * @param env.apiOrigin - `EXPO_PUBLIC_API_ORIGIN`, the web app serving the
 *   mobile API. Trace headers go to it only: the web's server-side Sentry
 *   continues the trace there. Supabase and the other hosts the app talks to
 *   (Stockfish's WebView, avatar storage) have no use for them, and a
 *   release build without the variable propagates to nothing.
 */
export function resolveSentryBuildOptions({
  env,
  isDev,
}: {
  readonly env: {
    readonly dsn?: string;
    readonly enableInDev?: string;
    readonly apiOrigin?: string;
  };
  readonly isDev: boolean;
}): SentryBuildOptions {
  const dsn = env.dsn || undefined;
  return {
    dsn,
    enabled: dsn !== undefined && (!isDev || env.enableInDev === "1"),
    tracesSampleRate: TRACES_SAMPLE_RATE,
    tracePropagationTargets: env.apiOrigin
      ? [env.apiOrigin.replace(/\/$/, "")]
      : [],
  };
}
