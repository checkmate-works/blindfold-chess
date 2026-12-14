/**
 * Key-based rate limiting — PostgreSQL trailing-window event count (the same
 * counting rule, and the same unlocked count-then-insert, as
 * `@/lib/security/rate-limit`).
 *
 * @description
 * Provides a database-backed rate limiter for unauthenticated endpoints that
 * cannot key on a user UUID (sign-in, sign-up, password reset, email resend,
 * contact form). Events are recorded in `rate_limit_key_events` and counted
 * per (subjectKey, action) pair within the configured time window.
 *
 * Two key namespaces are used:
 *   - `ip:<ip>`       — keyed on the client IP (see `getClientIp`).
 *   - `email:<sha256>` — keyed on `SHA-256(email.toLowerCase().trim())`, used
 *                        as a secondary per-account ceiling so an attacker
 *                        distributing across many IPs still hits a limit.
 *
 * @design Shared storage, cross-instance
 *
 * The previous implementation used a module-scope `Map`, which was per-Vercel-
 * instance and cleared on cold start — effectively ornamental. Persisting
 * events in Postgres gives cross-instance, cold-start-durable accounting that
 * matches the `rate_limit_events` (user-keyed) limiter.
 *
 * @design Parallel table to rate_limit_events
 *
 * `rate_limit_events.user_id` is `uuid NOT NULL` with a FK to `auth.users`,
 * so it cannot hold free-form keys like `ip:1.2.3.4`. A separate table
 * (`rate_limit_key_events`) avoids widening the existing schema and keeps
 * the user-keyed limiter untouched.
 */
import { and, eq, gt, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import 'server-only';

import { countRows } from '@/lib/db/list-query';

import { db, rateLimitKeyEvents } from '../db';
import { getClientIp } from './client-ip';

export type IpRateLimitConfig = { maxRequests: number; windowMs: number };

export const IP_RATE_LIMITS = {
  signIn: { maxRequests: 10, windowMs: 300_000 }, // 5 min, 10 requests
  signUp: { maxRequests: 5, windowMs: 300_000 }, // 5 min, 5 requests
  forgotPassword: { maxRequests: 3, windowMs: 300_000 }, // 5 min, 3 requests
  resendEmail: { maxRequests: 3, windowMs: 300_000 }, // 5 min, 3 requests
  resetPassword: { maxRequests: 5, windowMs: 300_000 }, // 5 min, 5 requests
  contact: { maxRequests: 3, windowMs: 60_000 }, // 1 min, 3 requests
  // Publishing a shared game is open to account-less authors, so it gates on
  // IP rather than user id. 5 / 10 min is generous for a human sharing a game
  // but caps scripted spam from a single source.
  publishGame: { maxRequests: 5, windowMs: 600_000 }, // 10 min, 5 requests
  // A signed-out visitor's like (or unlike). A visitor's id is a cookie they
  // can clear to get a new one, so a per-id limit would stop nothing; the IP
  // is the only key left. Lower than a member's per-user like limit
  // (`RATE_LIMITS.toggleLike`). Known limit: one IP can still add up to 30
  // likes a day, which can nudge a "most liked" ordering. Likes feed no rank,
  // experience or achievement, so that is the extent of the damage. Bots
  // spreading across many IPs are beyond this layer (Vercel Firewall's job).
  anonymousLike: { maxRequests: 30, windowMs: 86_400_000 }, // 24 h, 30 requests
} as const;

/**
 * Secondary per-account rate limits keyed by `SHA-256(email)`.
 *
 * Applied in addition to the IP limit for flows where the submitted email is
 * the attacker's effective target (sign-in, password reset, sign-up). Tighter
 * than the IP limits on purpose: an attacker rotating IPs still hits these.
 */
export const EMAIL_RATE_LIMITS = {
  signIn: { maxRequests: 5, windowMs: 900_000 }, // 15 min, 5 attempts per email
  forgotPassword: { maxRequests: 3, windowMs: 3_600_000 }, // 1 hour, 3 per email
  /**
   * 1 hour, 5 registrations per address.
   *
   * Registering an unconfirmed address replaces its earlier unconfirmed
   * registration with a brand-new auth user (`registerEmailAccount`). The Auth
   * server's own interval between confirmation emails is per user, so it
   * does not apply across those replacements: without this bucket, anyone
   * rotating IPs could keep one inbox receiving confirmation emails.
   *
   * The bucket cannot be used to learn whether an address is registered: it
   * is consumed before anything about the address is looked up, so it fills
   * at the same rate for a registered address, an unconfirmed one and an
   * unknown one, and when it trips is independent of the address's state.
   *
   * That is also why, unlike `forgotPassword`, an exceeded bucket is reported
   * to the caller as `rateLimited`. `forgotPassword` hides it to keep its
   * answer independent of whether the address is registered; here the answer
   * already is, and a silent success would leave a real user waiting for an
   * email that never comes.
   */
  signUp: { maxRequests: 5, windowMs: 3_600_000 },
} as const;

function windowStartSql(windowMs: number) {
  return sql`now() - ${windowMs / 1000.0}::double precision * interval '1 second'`;
}

async function countEventsInWindow(
  subjectKey: string,
  action: string,
  windowMs: number
): Promise<number> {
  return countRows(
    rateLimitKeyEvents,
    and(
      eq(rateLimitKeyEvents.subjectKey, subjectKey),
      eq(rateLimitKeyEvents.action, action),
      gt(rateLimitKeyEvents.createdAt, windowStartSql(windowMs))
    )
  );
}

/**
 * Check whether a given subject key for the given action is under the limit.
 *
 * If under the limit, a new event is inserted and `{ allowed: true }` returned.
 * If at or over the limit, NO event is inserted and `{ allowed: false }` is
 * returned.
 */
async function checkKeyRateLimit(
  subjectKey: string,
  action: string,
  config: IpRateLimitConfig
): Promise<{ allowed: boolean }> {
  const current = await countEventsInWindow(subjectKey, action, config.windowMs);
  if (current >= config.maxRequests) {
    return { allowed: false };
  }

  await db.insert(rateLimitKeyEvents).values({ subjectKey, action });
  return { allowed: true };
}

/**
 * IP-based rate limit guard for Server Actions (unauthenticated endpoints).
 *
 * Returns `{ error: 'rateLimited' }` if the limit is exceeded, or `null` if
 * the request is allowed (and an event has been recorded).
 *
 * @param ip - The client IP address (from `getClientIp()`), or `null` if
 *   unavailable. A `null` IP is mapped to a shared `unknown` bucket so that
 *   rate limiting cannot be bypassed by spoofing malformed headers that make
 *   IP extraction fail.
 * @param action - The action key for the rate limiter (e.g. `'signIn'`).
 * @param config - The IP rate limit configuration.
 */
export async function checkIpRateLimitGuard(
  ip: string | null,
  action: string,
  config: IpRateLimitConfig
): Promise<{ error: 'rateLimited' } | null> {
  const effectiveIp = ip ?? 'unknown';
  const { allowed } = await checkKeyRateLimit(`ip:${effectiveIp}`, action, config);
  if (!allowed) {
    return { error: 'rateLimited' };
  }
  return null;
}

/**
 * Build the rate-limit key for an email. Lowercased + trimmed first to
 * normalise trivial casing / whitespace differences; SHA-256 to avoid storing
 * the raw email as the limiter key (the limiter table is server-side only,
 * but hashing also prevents accidental leakage via logs / backups).
 */
function emailSubjectKey(email: string): string {
  return `email:${createHash('sha256').update(email.toLowerCase().trim()).digest('hex')}`;
}

/**
 * Email-based rate limit guard for Server Actions (unauthenticated endpoints).
 *
 * Secondary cap that applies *in addition to* the IP guard. An attacker
 * distributing a password-spray attack across thousands of IPs would still
 * hit this per-account ceiling.
 *
 * @param email - The submitted email address. Callers should pass the raw
 *   input; normalisation (lowercase + trim + hash) happens here.
 * @param action - The action key for the rate limiter (e.g. `'signIn'`).
 * @param config - The email rate limit configuration.
 */
export async function checkEmailRateLimitGuard(
  email: string,
  action: string,
  config: IpRateLimitConfig
): Promise<{ error: 'rateLimited' } | null> {
  const { allowed } = await checkKeyRateLimit(emailSubjectKey(email), action, config);
  if (!allowed) {
    return { error: 'rateLimited' };
  }
  return null;
}

/**
 * Per-email limiter for flows that must never show the caller that it fired.
 *
 * Draws from the same `email:<sha256>` bucket as `checkEmailRateLimitGuard`
 * (same normalisation, same table), but answers with a plain boolean instead
 * of a client-facing `{ error: 'rateLimited' }`. The caller decides what to
 * skip; nothing in the return value is shaped to be forwarded to the client.
 * Password reset uses this so that a full bucket suppresses the email while
 * the response stays byte-for-byte the same as a real send.
 *
 * Like every limiter here, an allowed call records an event (it consumes one
 * slot) and a refused call records nothing, so a full bucket drains on its
 * own once the window passes the earliest recorded attempt.
 *
 * @param action - Key into `EMAIL_RATE_LIMITS`; also the bucket's action key.
 * @param email - The submitted address, raw; normalised and hashed here.
 * @returns `true` when the attempt was within the limit and has been
 *   recorded, `false` when the bucket is full.
 */
export async function consumeEmailRateLimit(
  action: keyof typeof EMAIL_RATE_LIMITS,
  email: string
): Promise<boolean> {
  const { allowed } = await checkKeyRateLimit(
    emailSubjectKey(email),
    action,
    EMAIL_RATE_LIMITS[action]
  );
  return allowed;
}

/**
 * IP-based rate-limit guard for unauthenticated Server Actions, resolving the
 * client IP and the action's configured limit in one call.
 *
 * Returns `{ error: 'rateLimited' }` when the limit is exceeded, or `null`
 * when the request is allowed. This is the unauthenticated counterpart to
 * `authenticateAndGuard` (which keys on the user id): the pre-auth flows —
 * sign-up, sign-in, password reset — all gate on IP instead, and previously
 * each repeated the `getClientIp()` + `checkIpRateLimitGuard()` pair inline.
 *
 * @param action - Key into `IP_RATE_LIMITS`; also the rate-limiter bucket key.
 */
export async function guardByIpRateLimit(
  action: keyof typeof IP_RATE_LIMITS
): Promise<{ error: 'rateLimited' } | null> {
  const ip = await getClientIp();
  return checkIpRateLimitGuard(ip, action, IP_RATE_LIMITS[action]);
}
