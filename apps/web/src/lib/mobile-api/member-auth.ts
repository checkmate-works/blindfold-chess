import 'server-only';

import { userHasProfile } from '@/lib/auth';
import type { RateLimitConfig } from '@/lib/security/rate-limit';

import { type MobileAuthResult, authorizeMobileRequest } from './auth';
import { mobileError } from './response';

/**
 * {@link authorizeMobileRequest} for the routes only a registered member may
 * call: those that show another member, whom only a registered member can
 * report or block, and those that write something in the caller's name.
 *
 * Adds 403 `profileRequired` for a signed-in user who has not picked a
 * username yet. It is checked last, after the ban and the rate limit, so a
 * refused attempt is still charged. A suspended member is always refused:
 * there is no `allowBanned` here.
 *
 * Kept out of `./auth` because `@/lib/auth` brings the database client with
 * it, which the routes that only need the token check do not import.
 */
export async function authorizeMobileMember(
  ...args: [request: Request, options?: { rateLimit?: RateLimitConfig }]
): Promise<MobileAuthResult> {
  const auth = await authorizeMobileRequest(...args);
  if (!auth.ok) return auth;
  if (!(await userHasProfile(auth.user.id))) {
    return { ok: false, response: mobileError('profileRequired', 403) };
  }
  return auth;
}
