import type { UserIdentity } from '@supabase/supabase-js';
import { and, eq } from 'drizzle-orm';
import 'server-only';

import { appleRefreshTokens, db } from '@/lib/db';

import { APPLE_BUNDLE_ID, type AppleSignInConfig, readAppleSignInConfig } from './config';
import {
  type AppleGrant,
  AppleGrantRejectedError,
  exchangeAppleAuthorizationCode,
  revokeAppleRefreshToken,
  validateAppleRefreshToken,
} from './token-api';

/**
 * Keeping and revoking the Apple refresh tokens of `apple_refresh_tokens`
 * (the table's TSDoc says why they are kept).
 *
 * Tokens arrive by two routes:
 * - **A refresh token** that Supabase handed back after a browser sign-in or
 *   link (`session.provider_refresh_token`), issued to the web's Services ID.
 *   The web's `/auth/callback` passes it on, and the mobile app sends the one
 *   from its own browser flow (Android) to the mobile API.
 * - **An authorization code** from the iOS app's native sheet, issued to the
 *   bundle ID, which the app sends to the mobile API. Supabase verifies the
 *   sheet's ID token but never sees the code, so the server exchanges it.
 *
 * Either way Apple is asked which account the token belongs to, and the token
 * is kept only when that account is one of the user's `apple` identities:
 * a token passed in by a client could otherwise belong to anyone.
 */

export type RememberAppleTokenOutcome =
  /** Kept, or replaced the older token of the same account and client. */
  | 'stored'
  /** The server has no Apple key configured; nothing was kept. */
  | 'notConfigured'
  /** Apple refused the code or token. */
  | 'rejected'
  /** The token belongs to an Apple account not linked to this user. */
  | 'notOwnIdentity';

/** Apple's `sub` of each `apple` identity linked to the user. */
export function appleSubjectsOf(identities: readonly UserIdentity[] | undefined): Set<string> {
  const subjects = new Set<string>();
  for (const identity of identities ?? []) {
    if (identity.provider !== 'apple') continue;
    const sub = identity.identity_data?.sub;
    subjects.add(typeof sub === 'string' && sub !== '' ? sub : identity.id);
  }
  return subjects;
}

async function remember(
  userId: string,
  identities: readonly UserIdentity[] | undefined,
  clientId: string,
  obtain: () => Promise<AppleGrant>
): Promise<RememberAppleTokenOutcome> {
  let grant: AppleGrant;
  try {
    grant = await obtain();
  } catch (error) {
    if (error instanceof AppleGrantRejectedError) return 'rejected';
    throw error;
  }
  if (!appleSubjectsOf(identities).has(grant.appleSub)) return 'notOwnIdentity';

  await db
    .insert(appleRefreshTokens)
    .values({ userId, appleSub: grant.appleSub, clientId, refreshToken: grant.refreshToken })
    .onConflictDoUpdate({
      target: [appleRefreshTokens.userId, appleRefreshTokens.appleSub, appleRefreshTokens.clientId],
      set: { refreshToken: grant.refreshToken, updatedAt: new Date() },
    });
  return 'stored';
}

/**
 * Keep a refresh token issued to the web's Services ID — the browser flow's,
 * which Supabase returns as `provider_refresh_token`.
 *
 * @param identities - the user's identities as the auth server reports them
 *   now, so a just-linked Apple account is among them
 */
export async function rememberAppleRefreshToken(params: {
  userId: string;
  identities: readonly UserIdentity[] | undefined;
  refreshToken: string;
  config?: AppleSignInConfig | null;
}): Promise<RememberAppleTokenOutcome> {
  const config = params.config === undefined ? readAppleSignInConfig() : params.config;
  if (!config) return 'notConfigured';
  return remember(params.userId, params.identities, config.servicesId, () =>
    validateAppleRefreshToken(config, config.servicesId, params.refreshToken)
  );
}

/**
 * Exchange the iOS app's authorization code (issued to the bundle ID) and
 * keep the refresh token Apple returns.
 */
export async function rememberAppleAuthorizationCode(params: {
  userId: string;
  identities: readonly UserIdentity[] | undefined;
  authorizationCode: string;
  config?: AppleSignInConfig | null;
}): Promise<RememberAppleTokenOutcome> {
  const config = params.config === undefined ? readAppleSignInConfig() : params.config;
  if (!config) return 'notConfigured';
  return remember(params.userId, params.identities, APPLE_BUNDLE_ID, () =>
    exchangeAppleAuthorizationCode(config, APPLE_BUNDLE_ID, params.authorizationCode)
  );
}

/**
 * Revoke the user's kept Apple tokens at Apple and delete each row that was
 * revoked. Limited to one Apple account with `appleSub` (unlinking that
 * identity); every account otherwise (account deletion).
 *
 * Each token is tried even when an earlier one failed. Idempotent: a token
 * already dead at Apple counts as revoked, and a revoked row is gone.
 *
 * @throws when any token could not be revoked — also when tokens exist but
 *   the server has no Apple key configured — leaving those rows for the next
 *   attempt. The purge relies on this to hold the hard delete back.
 */
export async function revokeAppleTokens(
  userId: string,
  options: { appleSub?: string; config?: AppleSignInConfig | null } = {}
): Promise<{ revoked: number }> {
  const rows = await db
    .select()
    .from(appleRefreshTokens)
    .where(
      options.appleSub === undefined
        ? eq(appleRefreshTokens.userId, userId)
        : and(
            eq(appleRefreshTokens.userId, userId),
            eq(appleRefreshTokens.appleSub, options.appleSub)
          )
    );
  if (rows.length === 0) return { revoked: 0 };

  const config = options.config === undefined ? readAppleSignInConfig() : options.config;
  if (!config) {
    throw new Error(
      `${rows.length} Apple token(s) to revoke, but Sign in with Apple is not configured`
    );
  }

  let revoked = 0;
  const failures: unknown[] = [];
  for (const row of rows) {
    try {
      await revokeAppleRefreshToken(config, row.clientId, row.refreshToken);
      await db
        .delete(appleRefreshTokens)
        .where(
          and(
            eq(appleRefreshTokens.userId, row.userId),
            eq(appleRefreshTokens.appleSub, row.appleSub),
            eq(appleRefreshTokens.clientId, row.clientId)
          )
        );
      revoked += 1;
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(failures, `${failures.length} Apple token(s) could not be revoked`);
  }
  return { revoked };
}
