/**
 * Whether the web offers Sign in with Apple (`NEXT_PUBLIC_APPLE_SIGN_IN_ENABLED`).
 *
 * The browser flow needs more than the iOS app's native sheet: an Apple
 * Services ID whose Return URL is the Supabase callback, and that Services ID
 * listed first among the Apple provider's Client IDs in Supabase (the first
 * one is what Supabase sends Apple in a redirect). Until those exist the
 * button would only reach an Apple error page, so it stays hidden until the
 * deployment says otherwise, as the mobile app's Google button waits for
 * `EXPO_PUBLIC_OAUTH_PROVIDERS`.
 *
 * `NEXT_PUBLIC_*` is inlined at build time, so a change needs a new
 * deployment. The steps that must come first are in
 * `apps/web/docs/authentication-setup.md`.
 */
export const APPLE_SIGN_IN_ENABLED = process.env.NEXT_PUBLIC_APPLE_SIGN_IN_ENABLED === 'true';
