import 'server-only';

/**
 * The iOS app's bundle ID: the client ID of a token from the native Sign in
 * with Apple sheet. Must match `ios.bundleIdentifier` in
 * `apps/mobile/app.json`, and is listed (after the Services ID) among the
 * Apple provider's Client IDs in Supabase.
 */
export const APPLE_BUNDLE_ID = 'online.blindfoldchess.app';

/**
 * What the server needs to talk to Apple's token API on its own: exchanging
 * the iOS app's authorization code, checking a refresh token, revoking one.
 *
 * Every call to that API is authenticated with a client secret, a short JWT
 * signed with a Sign in with Apple private key (`.p8`) from the Apple
 * Developer account. Supabase signs in with a secret of its own (pasted into
 * its dashboard), but that one cannot be reused here: Supabase holds it, and
 * it expires every six months, whereas the server signs a fresh one per call.
 *
 * - `APPLE_TEAM_ID` — the developer team (Membership details).
 * - `APPLE_SIGN_IN_KEY_ID` — the key's ID (Certificates, Identifiers &
 *   Profiles → Keys).
 * - `APPLE_SIGN_IN_PRIVATE_KEY` — the `.p8` file's contents. Newlines may be
 *   written as `\n`, since some dashboards keep a value on one line.
 * - `APPLE_SERVICES_ID` — the web's client ID (Identifiers → Services IDs).
 */
export type AppleSignInConfig = {
  readonly teamId: string;
  readonly keyId: string;
  readonly privateKey: string;
  readonly servicesId: string;
};

/**
 * The configuration, or `null` while any variable is unset — local
 * development and Preview deployments, which never sign in with Apple.
 * Callers treat `null` as "nothing can be stored or revoked", never as a
 * reason to fail a sign-in.
 */
export function readAppleSignInConfig(
  env: Readonly<Record<string, string | undefined>> = process.env
): AppleSignInConfig | null {
  const teamId = env.APPLE_TEAM_ID?.trim();
  const keyId = env.APPLE_SIGN_IN_KEY_ID?.trim();
  const privateKey = env.APPLE_SIGN_IN_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();
  const servicesId = env.APPLE_SERVICES_ID?.trim();
  if (!teamId || !keyId || !privateKey || !servicesId) return null;
  return { teamId, keyId, privateKey, servicesId };
}
