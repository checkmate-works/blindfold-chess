import { cache } from 'react';

import { cookies } from 'next/headers';

import { IS_LOCAL_DEV } from '@/config';
import { createHash, randomBytes } from 'node:crypto';

import { getOptionalUser } from '@/lib/auth';

/**
 * Visitor identity for likes — who a signed-out browser is, as far as its
 * own likes are concerned.
 *
 * @design A random token in the cookie, only its hash in the database.
 *   The `bfc_visitor` cookie holds 32 random bytes (43 base64url characters);
 *   `likes.visitor_hash` stores the SHA-256 hex of that token and nothing
 *   else. Whoever holds the token can unlike that visitor's likes, so the
 *   value the database keeps must not be one a cookie can be rebuilt from:
 *   `likes` is unreadable to the public today (no RLS policy, and the
 *   production Data API is off), but that is one setting away from changing,
 *   and a hash seen in a backup, an admin screen or a log must not let
 *   anyone remove someone else's likes. Same "never store the raw token"
 *   scheme as `@/lib/games/manage-token`.
 *
 *   The token is not signed (no HMAC). 256 random bits cannot be guessed, and
 *   the only thing a signature would add is stopping a visitor from choosing
 *   their own id — which is pointless, since clearing the cookie gets anyone a
 *   fresh id anyway. A signature would only add a secret environment
 *   variable and a deployment step.
 *
 * @design The cookie is written only by a like, never by a page view.
 *   A visitor who never presses a heart carries no identifier from us at all:
 *   pages only read the cookie (`readVisitorHash`, `getAnonymousViewerHash`),
 *   and only `ensureVisitorHash`, called from the like Server Actions, sets
 *   it. Because the visitor asked for what the cookie does (their heart stays
 *   pressed and can be pressed again to take the like back), it is a
 *   functional cookie, not an analytics one: it is not behind the consent
 *   banner, and the privacy policy lists it. Attributes:
 *   - `httpOnly: true` — no script needs to read it.
 *   - `sameSite: 'lax'` — survives a top-level navigation back to the site
 *     but does not travel with cross-site subrequests.
 *   - `secure` — except in local dev over plain http, where the browser
 *     would drop the write.
 *   - `path: '/'`, `maxAge` 365 days.
 *
 * @design The cookie is set once, when it is issued, and not re-set on later
 *   likes. Setting any cookie from a Server Action makes Next.js treat the
 *   action as having revalidated: the server re-renders the caller's whole
 *   current page into the action response and the client router refreshes
 *   all dynamic data (checked in Next.js 16.4's action handler — the cookie
 *   adapter's `set` marks the path as revalidated). That is exactly the cost
 *   the like actions avoid by never calling `revalidatePath` (256 KB per like
 *   on the home feed, see `performEntityToggleLike`), so it is paid once per
 *   visitor, on their first like, rather than on every like. The consequence
 *   is that the cookie expires 365 days after the first like instead of after
 *   the last one.
 *
 * Server-only in practice: it imports `node:crypto` and `next/headers`.
 */

/** Name of the cookie that holds a signed-out visitor's like token. */
export const VISITOR_COOKIE_NAME = 'bfc_visitor';

/** 365 days, in seconds (the unit `cookies().set` takes for `maxAge`). */
export const VISITOR_COOKIE_MAX_AGE_SEC = 365 * 24 * 60 * 60;

/** 32 bytes of entropy → 43-char base64url token. */
const VISITOR_TOKEN_BYTES = 32;

/**
 * The exact shape `randomBytes(32).toString('base64url')` produces. Anything
 * else in the cookie was not issued by us and is ignored rather than hashed,
 * so a hand-made value never becomes a row's `visitor_hash`.
 */
const VISITOR_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** SHA-256 hex of a visitor token — the only form stored in `likes.visitor_hash`. */
export function hashVisitorToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

async function readVisitorToken(): Promise<string | null> {
  const value = (await cookies()).get(VISITOR_COOKIE_NAME)?.value;
  return value !== undefined && VISITOR_TOKEN_PATTERN.test(value) ? value : null;
}

/**
 * The hash of this request's visitor token, or `null` when the cookie is
 * absent or malformed. Reads only; never sets the cookie, so it is safe from
 * a Server Component.
 *
 * Does not look at the session: a signed-in member's browser may still carry
 * the cookie from before they signed in. Callers deciding who the viewer is
 * use {@link getAnonymousViewerHash}.
 */
export async function readVisitorHash(): Promise<string | null> {
  const token = await readVisitorToken();
  return token === null ? null : hashVisitorToken(token);
}

/**
 * The visitor hash to use for "did I like this" when nobody is signed in, or
 * `null` — memoised per request.
 *
 * A session always wins: when a member is signed in this is `null` even if
 * the browser also carries a visitor cookie, so a member never sees the
 * hearts they pressed as a visitor shown as pressed (the likes are not
 * carried over to the account; see `resolveLikeActor`).
 *
 * The cookie is read first and the session only asked about when there is a
 * cookie: for the common signed-out page view without one, that skips the
 * Auth lookup entirely. The answer is the same either way.
 */
export const getAnonymousViewerHash = cache(async (): Promise<string | null> => {
  const hash = await readVisitorHash();
  if (hash === null) return null;
  return (await getOptionalUser()) ? null : hash;
});

/**
 * The visitor hash for a like being written, issuing the cookie when the
 * browser has none (or a malformed one). For Server Actions only: cookies can
 * be set there and nowhere a page renders.
 *
 * An existing valid cookie is used as it is and not re-set; see the module's
 * note on why re-setting a cookie costs a full page re-render.
 */
export async function ensureVisitorHash(): Promise<string> {
  const existing = await readVisitorToken();
  if (existing !== null) return hashVisitorToken(existing);

  const token = randomBytes(VISITOR_TOKEN_BYTES).toString('base64url');
  (await cookies()).set(VISITOR_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: !IS_LOCAL_DEV,
    path: '/',
    maxAge: VISITOR_COOKIE_MAX_AGE_SEC,
  });
  return hashVisitorToken(token);
}
