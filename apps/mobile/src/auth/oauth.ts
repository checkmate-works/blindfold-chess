import { Platform } from "react-native";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { APPLE_OAUTH_SCOPES } from "@blindfold-chess/features/account";

import { callMobileApi } from "./api-client";
import {
  parseOAuthRedirect,
  resolveOAuthProviders,
  type OAuthProvider,
} from "./oauth-providers";
import { supabase } from "./supabase-client";

/**
 * The providers this build offers (see `resolveOAuthProviders`), or none when
 * the build has no backend.
 */
export const OAUTH_PROVIDERS: readonly OAuthProvider[] = supabase
  ? resolveOAuthProviders({
      setting: process.env.EXPO_PUBLIC_OAUTH_PROVIDERS,
      platform: Platform.OS,
    })
  : [];

/**
 * Where Supabase sends the browser back to after a browser sign-in (Google,
 * and Apple on Android):
 * `blindfold-chess://auth-callback` in a build, an `exp://…/--/auth-callback`
 * URL in Expo Go. Supabase only redirects to a URL on its allow list
 * (Authentication → URL Configuration → Redirect URLs), so this exact URL has
 * to be listed there before the browser buttons can work.
 */
export const OAUTH_REDIRECT_URL = Linking.createURL("auth-callback");

/** `cancelled`: the user closed the sheet or browser; show nothing. */
export type OAuthResult = "signedIn" | "cancelled" | "failed";

/**
 * Sign in with Apple through the native sheet, then hands Apple's ID token to
 * Supabase (`signInWithIdToken`), which creates the user on first use.
 *
 * The nonce ties the token to this request so a token captured elsewhere
 * cannot be replayed: Apple embeds the SHA-256 of the nonce in the token, and
 * Supabase hashes the raw nonce it is given and compares the two.
 *
 * Once signed in, the sheet's one-time authorization code goes to the server
 * (`reportAppleToken`), which exchanges it for the refresh token that account
 * deletion revokes at Apple.
 */
async function signInWithAppleSheet(): Promise<OAuthResult> {
  if (!supabase) return "failed";
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    rawNonce,
  );
  let identityToken: string | null;
  let authorizationCode: string | null;
  try {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashedNonce,
    });
    identityToken = credential.identityToken;
    authorizationCode = credential.authorizationCode;
  } catch (error) {
    if ((error as { code?: string }).code === "ERR_REQUEST_CANCELED") {
      return "cancelled";
    }
    console.warn("Sign in with Apple failed", error);
    return "failed";
  }
  if (!identityToken) return "failed";
  const { error } = await supabase.auth.signInWithIdToken({
    provider: "apple",
    token: identityToken,
    nonce: rawNonce,
  });
  if (error) {
    console.warn("Supabase rejected the Apple token", error);
    return "failed";
  }
  if (authorizationCode) void reportAppleToken({ authorizationCode });
  return "signedIn";
}

/**
 * Hands the server what lets it revoke this Sign in with Apple when the
 * account is deleted (`POST /apple-token`), without holding up the sign-in:
 * a failure is only logged, since the account works the same without it.
 */
async function reportAppleToken(
  body: { authorizationCode: string } | { refreshToken: string },
): Promise<void> {
  const response = await callMobileApi("/apple-token", {
    method: "POST",
    body,
  });
  if (typeof response === "string" || !response.ok) {
    console.warn(
      "Could not report the Apple sign-in to the server",
      typeof response === "string" ? response : response.status,
    );
  }
}

/**
 * Sign-in through Supabase's hosted OAuth page in an in-app browser session
 * (ASWebAuthenticationSession on iOS, Custom Tabs on Android), with PKCE:
 * Supabase redirects back with a one-time `code`, which is exchanged here for
 * the session. No client ID lives in the app; the provider configured in
 * Supabase for the web is the one used — Google, and Apple on Android, whose
 * refresh token is then reported to the server like the sheet's code.
 */
async function signInThroughBrowser(
  provider: OAuthProvider,
): Promise<OAuthResult> {
  if (!supabase) return "failed";
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: OAUTH_REDIRECT_URL,
      skipBrowserRedirect: true,
      ...(provider === "apple" ? { scopes: APPLE_OAUTH_SCOPES } : {}),
    },
  });
  if (error || !data.url) {
    console.warn(`Could not start ${provider} sign-in`, error);
    return "failed";
  }
  const result = await WebBrowser.openAuthSessionAsync(
    data.url,
    OAUTH_REDIRECT_URL,
  );
  if (result.type !== "success") {
    return result.type === "cancel" || result.type === "dismiss"
      ? "cancelled"
      : "failed";
  }
  const redirect = parseOAuthRedirect(result.url);
  if (redirect.kind === "error") {
    console.warn(`${provider} sign-in was refused`, redirect.description);
    return "failed";
  }
  const { data: exchanged, error: exchangeError } =
    await supabase.auth.exchangeCodeForSession(redirect.code);
  if (exchangeError) {
    console.warn(
      `Could not exchange the ${provider} sign-in code`,
      exchangeError,
    );
    return "failed";
  }
  const refreshToken = exchanged.session?.provider_refresh_token;
  if (provider === "apple" && refreshToken) {
    void reportAppleToken({ refreshToken });
  }
  return "signedIn";
}

/** Apple through the native sheet where iOS has one, else through the browser. */
export function signInWith(provider: OAuthProvider): Promise<OAuthResult> {
  if (provider === "apple" && Platform.OS === "ios") {
    return signInWithAppleSheet();
  }
  return signInThroughBrowser(provider);
}
