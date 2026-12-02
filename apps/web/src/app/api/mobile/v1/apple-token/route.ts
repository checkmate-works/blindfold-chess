import {
  rememberAppleAuthorizationCode,
  rememberAppleRefreshToken,
} from '@/lib/apple/refresh-tokens';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

/** A non-empty body field as a string, or undefined. */
function stringField(body: unknown, key: string): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const value = (body as Record<string, unknown>)[key];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * Hands the server what it needs to revoke the app's Sign in with Apple at
 * account deletion (`apple_refresh_tokens` says why), right after the app
 * signs in with Apple. One of:
 *
 * - `{ authorizationCode }` — from the iOS native sheet, issued to the
 *   bundle ID. Valid for five minutes and once only, so the app sends it as
 *   soon as Supabase has accepted the sheet's ID token.
 * - `{ refreshToken }` — `provider_refresh_token` of a session from the
 *   browser flow (Android), issued to the web's Services ID.
 *
 * Either way the server asks Apple whose token it is and keeps it only when
 * that Apple account is one of the signed-in user's `apple` identities.
 *
 * Answers `{ stored: boolean }` with 200 whenever the request was well formed:
 * a token Apple refuses, or a server with no Apple key configured, changes
 * nothing for the user, so the app has nothing to show or retry. 400
 * `invalidRequest` for a body with neither field.
 */
export async function POST(request: Request) {
  return withMobileErrors('apple-token', async () => {
    const auth = await authorizeMobileRequest(request, {
      rateLimit: RATE_LIMITS.rememberAppleToken,
    });
    if (!auth.ok) return auth.response;
    const body = await readJsonBody(request);
    const authorizationCode = stringField(body, 'authorizationCode');
    const refreshToken = stringField(body, 'refreshToken');
    const { user } = auth;

    const outcome = authorizationCode
      ? await rememberAppleAuthorizationCode({
          userId: user.id,
          identities: user.identities,
          authorizationCode,
        })
      : refreshToken
        ? await rememberAppleRefreshToken({
            userId: user.id,
            identities: user.identities,
            refreshToken,
          })
        : undefined;
    if (outcome === undefined) return mobileError('invalidRequest', 400);
    return mobileJson({ stored: outcome === 'stored' });
  });
}

export const OPTIONS = mobilePreflight;
