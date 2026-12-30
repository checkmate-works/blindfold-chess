/**
 * Login providers this product knows how to name and reason about.
 *
 * `email` is the password login (Supabase Auth's `email` identity). `google`
 * and `apple` are the OAuth providers; both sign in on the web, and Apple also
 * through the native sheet in the iOS app.
 *
 * Anything else that Supabase Auth might one day report (a provider enabled
 * on the Dashboard before the app learned about it) is dropped by the readers
 * that use {@link isKnownAuthProvider}: it has no dictionary entry and is not
 * a login method the guard can reason about.
 */
export type KnownAuthProvider = "email" | "google" | "apple";

const KNOWN_AUTH_PROVIDERS: ReadonlySet<string> = new Set<KnownAuthProvider>([
  "email",
  "google",
  "apple",
]);

export function isKnownAuthProvider(
  provider: string,
): provider is KnownAuthProvider {
  return KNOWN_AUTH_PROVIDERS.has(provider);
}

/**
 * What Sign in with Apple asks for through Supabase's OAuth redirect: the
 * email only. A member chooses a username on the set-up page, so the name
 * Apple would share is never used. Linking an Apple account to an existing
 * one asks for the same, since the identity it makes is the same.
 */
export const APPLE_OAUTH_SCOPES = "email";
