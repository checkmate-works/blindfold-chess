import { useEffect } from "react";
import { isRunningInExpoGo } from "expo";
import { useNavigationContainerRef } from "expo-router";
import * as Sentry from "@sentry/react-native";

import { resolveSentryBuildOptions } from "./options";

/**
 * Expo Go cannot measure time to initial display or slow and frozen frames,
 * so both are off there.
 */
const inExpoGo = isRunningInExpoGo();

/**
 * Names each trace after the route it navigated to, once
 * `useSentryNavigationTracing` has handed it the navigation container.
 *
 * Not `Sentry.expoRouterIntegration`, which finds the container by itself: it
 * reads `expo-router/build/global-state/router-store`, a module Expo Router 58
 * no longer has, so it records nothing. (The SDK still requires that module
 * inside a try/catch whether the integration is used or not, so every bundle
 * logs Metro warnings that `router-store` does not exist; they are harmless.)
 * This one reports a route by its file name (`learn/[slug]`), never the
 * params it was opened with.
 */
const navigationIntegration = Sentry.reactNavigationIntegration({
  enableTimeToInitialDisplay: !inExpoGo,
});

/**
 * Start Sentry. Called once, at the top of the root layout's module, so that
 * it runs before any screen and catches errors thrown while the app starts.
 *
 * What it sends, to the `blindfold-chess-mobile` project:
 * - Errors: JS exceptions (render errors included) and unhandled
 *   rejections, native crashes, and whatever calls `Sentry.captureException`.
 * - Traces: navigations between routes and the fetches made during them, at
 *   `TRACES_SAMPLE_RATE`.
 * - Logs: `console.warn` and `console.error`, which is how the app already
 *   records what failed (a sign-in the provider refused, storage that could
 *   not be read). They also appear as breadcrumbs on the next error.
 *
 * What it leaves out:
 * - Session Replay: the web dropped it after its replay quota ran out, and a
 *   recording of the board would show little a stack trace does not.
 * - Personal data: `sendDefaultPii` stays off, so no IP address is stored,
 *   and routes are reported by their template without their params. That is
 *   what lets the App Store privacy label list the data as not linked to the
 *   user. No user ID is attached for the same reason.
 */
export function initSentry(): void {
  const build = resolveSentryBuildOptions({
    env: {
      dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
      enableInDev: process.env.EXPO_PUBLIC_SENTRY_ENABLE_DEV,
      apiOrigin: process.env.EXPO_PUBLIC_API_ORIGIN,
    },
    isDev: __DEV__,
  });

  Sentry.init({
    dsn: build.dsn,
    enabled: build.enabled,
    sendDefaultPii: false,
    tracesSampleRate: build.tracesSampleRate,
    tracePropagationTargets: [...build.tracePropagationTargets],
    enableLogs: true,
    enableNativeFramesTracking: !inExpoGo,
    integrations: [
      navigationIntegration,
      Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
    ],
  });
}

/**
 * Hand Expo Router's navigation container to Sentry. Called once, from the
 * root layout, the first component that can read it.
 */
export function useSentryNavigationTracing(): void {
  const ref = useNavigationContainerRef();
  useEffect(() => {
    navigationIntegration.registerNavigationContainer(ref);
  }, [ref]);
}
