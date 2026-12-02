import { createPrivateKey, sign } from 'node:crypto';

/**
 * Longest lifetime Apple accepts for a client secret: six months
 * (15,777,000 seconds). Apple refuses a secret whose `exp` lies further out.
 */
export const APPLE_CLIENT_SECRET_MAX_TTL_SECONDS = 15_777_000;

/** What signing a client secret takes: the team and the Sign in with Apple key. */
export type AppleSigningKey = {
  teamId: string;
  keyId: string;
  /** The `.p8` file's PEM text. */
  privateKey: string;
};

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

/**
 * The client secret Apple's token endpoints ask for: an ES256 JWT signed with
 * the Sign in with Apple key, issued by the team, for one client ID (a
 * Services ID or the app's bundle ID).
 *
 * Kept free of `server-only` so `scripts/apple-client-secret.ts` can sign the
 * long-lived secret the Supabase Dashboard's Apple provider takes; the server
 * signs a short-lived one per request through `createAppleClientSecret`.
 */
export function signAppleClientSecret(
  key: AppleSigningKey,
  clientId: string,
  { now = new Date(), ttlSeconds }: { now?: Date; ttlSeconds: number }
): string {
  if (ttlSeconds <= 0 || ttlSeconds > APPLE_CLIENT_SECRET_MAX_TTL_SECONDS) {
    throw new RangeError(
      `ttlSeconds must be between 1 and ${APPLE_CLIENT_SECRET_MAX_TTL_SECONDS} (Apple's limit)`
    );
  }
  const iat = Math.floor(now.getTime() / 1000);
  const header = base64url(JSON.stringify({ alg: 'ES256', kid: key.keyId }));
  const payload = base64url(
    JSON.stringify({
      iss: key.teamId,
      iat,
      exp: iat + ttlSeconds,
      aud: 'https://appleid.apple.com',
      sub: clientId,
    })
  );
  const signingInput = `${header}.${payload}`;
  // ES256 in a JWT is the raw r‖s pair, not the DER that Node signs by default.
  const signature = sign('sha256', Buffer.from(signingInput), {
    key: createPrivateKey(key.privateKey),
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${base64url(signature)}`;
}
