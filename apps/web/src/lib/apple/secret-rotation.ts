import { type AppleSigningKey, signAppleClientSecret } from './client-secret';

/**
 * Lifetime of the client secret pasted into Supabase's Apple provider. The
 * rotation job runs weekly, so a secret is replaced long before it expires:
 * several runs in a row can fail or be dropped before sign-in breaks.
 */
export const SUPABASE_APPLE_SECRET_TTL_DAYS = 180;

const SUPABASE_API = 'https://api.supabase.com';
const APPLE_TOKEN_URL = 'https://appleid.apple.com/auth/token';
const REQUEST_TIMEOUT_MS = 15_000;

export type RotationInput = {
  key: AppleSigningKey;
  /** The web's Services ID, the client ID Supabase's redirect flow uses. */
  servicesId: string;
  /** Supabase project ref (the subdomain of `<ref>.supabase.co`). */
  projectRef: string;
  /** A Supabase personal access token, for the Management API. */
  accessToken: string;
  now?: Date;
  fetchImpl?: typeof fetch;
};

export class RotationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RotationError';
  }
}

/**
 * Asks Apple whether it accepts the new secret before Supabase is given it,
 * so a wrong key, team or Services ID never replaces a working secret.
 *
 * Apple authenticates the client before it looks at the grant, so a made-up
 * authorization code answers `invalid_grant` when the secret is good and
 * `invalid_client` when it is not.
 */
async function assertAppleAcceptsSecret(
  servicesId: string,
  secret: string,
  fetchImpl: typeof fetch
): Promise<void> {
  const response = await fetchImpl(APPLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: 'secret-rotation-probe',
      client_id: servicesId,
      client_secret: secret,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const body = (await response.json().catch(() => ({}))) as { error?: unknown };
  if (body.error === 'invalid_grant') return;
  throw new RotationError(
    `Apple did not accept the new client secret (HTTP ${response.status}, error: ${String(body.error)}). ` +
      'Check APPLE_TEAM_ID, APPLE_SIGN_IN_KEY_ID, APPLE_SIGN_IN_PRIVATE_KEY and APPLE_SERVICES_ID. Supabase was not changed.'
  );
}

/**
 * Refuses to rotate when the Supabase Apple provider's first client ID is not
 * the Services ID: the redirect flow signs in with the first one, so a secret
 * for any other would break web sign-in rather than renew it.
 */
async function assertSupabaseUsesServicesId(
  input: RotationInput,
  fetchImpl: typeof fetch
): Promise<void> {
  const response = await fetchImpl(`${SUPABASE_API}/v1/projects/${input.projectRef}/config/auth`, {
    headers: { authorization: `Bearer ${input.accessToken}` },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new RotationError(
      `Could not read the Supabase auth config (HTTP ${response.status}). Check SUPABASE_ACCESS_TOKEN.`
    );
  }
  const config = (await response.json()) as {
    external_apple_enabled?: unknown;
    external_apple_client_id?: unknown;
  };
  const clientIds =
    typeof config.external_apple_client_id === 'string'
      ? config.external_apple_client_id.split(',').map((id) => id.trim())
      : [];
  if (config.external_apple_enabled !== true || clientIds[0] !== input.servicesId) {
    throw new RotationError(
      `Supabase's Apple provider must be enabled with ${input.servicesId} as its first client ID ` +
        `(found: ${clientIds.join(',') || 'none'}). Supabase was not changed.`
    );
  }
}

/**
 * Signs a new client secret for Supabase's Apple provider, checks it with
 * Apple, and stores it through the Supabase Management API. Returns when the
 * new secret expires. The secret itself is never returned or logged.
 */
export async function rotateSupabaseAppleSecret(
  input: RotationInput
): Promise<{ expiresAt: Date }> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const now = input.now ?? new Date();
  const ttlSeconds = SUPABASE_APPLE_SECRET_TTL_DAYS * 24 * 60 * 60;
  const secret = signAppleClientSecret(input.key, input.servicesId, { now, ttlSeconds });

  await assertSupabaseUsesServicesId(input, fetchImpl);
  await assertAppleAcceptsSecret(input.servicesId, secret, fetchImpl);

  const response = await fetchImpl(`${SUPABASE_API}/v1/projects/${input.projectRef}/config/auth`, {
    method: 'PATCH',
    headers: {
      authorization: `Bearer ${input.accessToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ external_apple_secret: secret }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new RotationError(
      `Supabase refused the new secret (HTTP ${response.status}). The previous secret is still in place.`
    );
  }
  return { expiresAt: new Date(now.getTime() + ttlSeconds * 1000) };
}
