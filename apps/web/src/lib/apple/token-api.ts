import { createPrivateKey, sign } from 'node:crypto';
import 'server-only';

import type { AppleSignInConfig } from './config';

const APPLE_ORIGIN = 'https://appleid.apple.com';

/** Lifetime of a client secret signed here; it is used for one request. */
const CLIENT_SECRET_TTL_SECONDS = 300;

/** Abort a call to Apple after this long, so a hung request cannot stall a deletion. */
const REQUEST_TIMEOUT_MS = 10_000;

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

/**
 * The client secret Apple's token API asks for: an ES256 JWT signed with the
 * Sign in with Apple key, issued by the team, for one client ID. Apple accepts
 * one valid for up to six months; this one lives five minutes, because a new
 * one is signed for every request.
 */
export function createAppleClientSecret(
  config: AppleSignInConfig,
  clientId: string,
  now: Date = new Date()
): string {
  const iat = Math.floor(now.getTime() / 1000);
  const header = base64url(JSON.stringify({ alg: 'ES256', kid: config.keyId }));
  const payload = base64url(
    JSON.stringify({
      iss: config.teamId,
      iat,
      exp: iat + CLIENT_SECRET_TTL_SECONDS,
      aud: APPLE_ORIGIN,
      sub: clientId,
    })
  );
  const signingInput = `${header}.${payload}`;
  // ES256 in a JWT is the raw r‖s pair, not the DER that Node signs by default.
  const signature = sign('sha256', Buffer.from(signingInput), {
    key: createPrivateKey(config.privateKey),
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${base64url(signature)}`;
}

/**
 * The `sub` claim of an ID token Apple returned. The signature is not
 * checked: the token is read straight from Apple's own response to a request
 * this server authenticated, over TLS, so nothing else could have written it.
 * A token from anywhere else must never be read with this.
 */
function subjectOfAppleIdToken(idToken: string): string {
  const payload = idToken.split('.')[1];
  if (!payload) throw new Error('Apple returned a malformed ID token');
  const claims: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  const sub = (claims as { sub?: unknown }).sub;
  if (typeof sub !== 'string' || sub === '') throw new Error('Apple ID token has no subject');
  return sub;
}

/** Apple's answer when a grant is refused, as opposed to Apple being unreachable. */
export class AppleGrantRejectedError extends Error {
  constructor(readonly appleError: string) {
    super(`Apple rejected the grant: ${appleError}`);
    this.name = 'AppleGrantRejectedError';
  }
}

async function postToApple(path: string, body: Record<string, string>): Promise<Response> {
  return fetch(`${APPLE_ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

async function readAppleError(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  const error = (body as { error?: unknown } | null)?.error;
  return typeof error === 'string' ? error : `http_${response.status}`;
}

export type AppleGrant = {
  /** The refresh token Apple issued (or the one that was checked). */
  readonly refreshToken: string;
  /** The Apple account the token belongs to. */
  readonly appleSub: string;
};

/**
 * Exchange an authorization code for tokens (`grant_type=authorization_code`).
 * The iOS app's native sheet hands its code over; the code lives five
 * minutes and can be used once.
 *
 * @throws {AppleGrantRejectedError} when Apple refuses the code
 */
export async function exchangeAppleAuthorizationCode(
  config: AppleSignInConfig,
  clientId: string,
  code: string
): Promise<AppleGrant> {
  const response = await postToApple('/auth/token', {
    client_id: clientId,
    client_secret: createAppleClientSecret(config, clientId),
    code,
    grant_type: 'authorization_code',
  });
  if (!response.ok) throw new AppleGrantRejectedError(await readAppleError(response));
  const body = (await response.json()) as { refresh_token?: unknown; id_token?: unknown };
  if (typeof body.refresh_token !== 'string' || typeof body.id_token !== 'string') {
    throw new Error('Apple token response is missing refresh_token or id_token');
  }
  return { refreshToken: body.refresh_token, appleSub: subjectOfAppleIdToken(body.id_token) };
}

/**
 * Check a refresh token with Apple (`grant_type=refresh_token`) and learn
 * which Apple account it belongs to. Used for a token that did not come with
 * an ID token: the one Supabase hands back after a browser sign-in. The
 * refresh token itself stays the same; Apple only issues new access tokens.
 *
 * @throws {AppleGrantRejectedError} when Apple refuses the token
 */
export async function validateAppleRefreshToken(
  config: AppleSignInConfig,
  clientId: string,
  refreshToken: string
): Promise<AppleGrant> {
  const response = await postToApple('/auth/token', {
    client_id: clientId,
    client_secret: createAppleClientSecret(config, clientId),
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });
  if (!response.ok) throw new AppleGrantRejectedError(await readAppleError(response));
  const body = (await response.json()) as { id_token?: unknown };
  if (typeof body.id_token !== 'string') {
    throw new Error('Apple refresh response is missing id_token');
  }
  return { refreshToken, appleSub: subjectOfAppleIdToken(body.id_token) };
}

/**
 * Revoke a refresh token (`/auth/revoke`). Revoking it also ends the access
 * tokens issued from it and removes the app from the user's "Sign in with
 * Apple" list once no token is left.
 *
 * `invalid_grant` means the token is already dead (revoked here before, or
 * by the user from their Apple account settings), which is the outcome this
 * call wants, so it counts as done.
 *
 * @throws when Apple cannot be reached or refuses the request itself
 *   (`invalid_client`: a wrong key, team or client ID)
 */
export async function revokeAppleRefreshToken(
  config: AppleSignInConfig,
  clientId: string,
  refreshToken: string
): Promise<void> {
  const response = await postToApple('/auth/revoke', {
    client_id: clientId,
    client_secret: createAppleClientSecret(config, clientId),
    token: refreshToken,
    token_type_hint: 'refresh_token',
  });
  if (response.ok) return;
  const error = await readAppleError(response);
  if (error === 'invalid_grant') return;
  throw new AppleGrantRejectedError(error);
}
