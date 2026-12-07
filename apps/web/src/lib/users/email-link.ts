/**
 * The one-time links in the sign-up confirmation, password recovery and
 * email-change emails, and the rule that opening one does not use it.
 *
 * @description
 * `GET /auth/callback` with such a link parks its token in an httpOnly
 * cookie ({@link EMAIL_LINK_COOKIE}) and sends the visitor to the landing
 * page `/email-link` ({@link emailLinkHref}). The page's button POSTs back to
 * `/auth/callback`, and only that POST verifies the token, or exchanges the
 * PKCE `code` that a recovery email built from `{{ .ConfirmationURL }}`
 * comes back with. A link that cannot be used ends on the same page in its
 * invalid state, whether or not the visitor is signed in.
 *
 * @design Why the link is not used on GET
 *
 * A one-time link that is used on GET works only for the first request that
 * reaches it. Mail scanners open links before the recipient does (Supabase
 * docs, Email Templates, "Email prefetching", which suggests confirming with
 * a button on the app's own page), and a mail client can request the same
 * link twice: on 2026-12-05 Gmail on Android sent two identical requests for
 * a recovery link 240 ms apart (production request log). The first used the
 * code and issued the session, the second failed, and the browser showed
 * the second. A GET that only parks the token can be repeated any number of
 * times.
 *
 * Why a cookie rather than the landing page's URL: a page URL is recorded by
 * analytics and error monitoring, and a recovery token found there would let
 * whoever reads them set the account's password until it expires. The
 * cookie is sent to `/auth/callback` only.
 *
 * Why the failure has its own page: it used to go to the sign-in page, which
 * sends a signed-in visitor on to the account area with an "already signed
 * in" toast, so the failure was never shown to the people most likely to
 * open a recovery link (those adding a password while signed in).
 *
 * Not `server-only`: constants and pure functions, shared by the route, the
 * landing page and its client form.
 */

/** The emails whose link lands on `/email-link`. */
export const EMAIL_LINK_TYPES = ['signup', 'recovery', 'email_change'] as const;
export type EmailLinkType = (typeof EMAIL_LINK_TYPES)[number];

export function readEmailLinkType(value: unknown): EmailLinkType | null {
  return EMAIL_LINK_TYPES.find((type) => type === value) ?? null;
}

/**
 * A link waiting for its button press: which email it came from, the
 * credential to use, and the sign-up's `next`.
 *
 * - `tokenHash` — the `{{ .TokenHash }}` link every template sends
 * - `code` — the PKCE return of a recovery email built from
 *   `{{ .ConfirmationURL }}` (only the browser that asked for the email holds
 *   its verifier). Kept while a production template may still be the default.
 */
export type ParkedEmailLink = {
  type: EmailLinkType;
  next: string | null;
} & ({ tokenHash: string; code?: undefined } | { code: string; tokenHash?: undefined });

/**
 * The email link in a `/auth/callback` query, or `null` for anything else
 * (OAuth returns, identity-link returns). A `code` counts only with
 * `type=recovery`, which `resetPasswordForEmail`'s `redirectTo` carries; any
 * other `code` is an OAuth sign-in.
 */
export function readEmailLink(searchParams: URLSearchParams): ParkedEmailLink | null {
  const type = readEmailLinkType(searchParams.get('type'));
  if (!type) return null;
  const next = searchParams.get('next');
  const tokenHash = searchParams.get('token_hash');
  if (tokenHash) return { type, next, tokenHash };
  const code = searchParams.get('code');
  if (code && type === 'recovery') return { type, next, code };
  return null;
}

/** Cookie holding the {@link ParkedEmailLink} between the GET and the POST. */
export const EMAIL_LINK_COOKIE = 'bfc_email_link';

/**
 * Options for {@link EMAIL_LINK_COOKIE}. Deleting the cookie must use the same
 * `path`.
 *
 * - `httpOnly` and `path: '/auth/callback'`: it carries a credential, and
 *   only the route that uses it needs it.
 * - `maxAge` of one hour: the life of an email link. A token that has
 *   expired by the time the button is pressed fails at the auth server and
 *   lands on the invalid state.
 */
export const EMAIL_LINK_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/auth/callback',
  maxAge: 60 * 60,
} as const;

export function serializeEmailLink(link: ParkedEmailLink): string {
  return JSON.stringify(link);
}

/** The parked link, or `null` when the cookie is missing or not one of ours. */
export function parseEmailLink(value: string | undefined): ParkedEmailLink | null {
  if (!value) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const record = parsed as Record<string, unknown>;
  const type = readEmailLinkType(record.type);
  const next = typeof record.next === 'string' ? record.next : null;
  if (!type) return null;
  if (typeof record.tokenHash === 'string' && record.tokenHash !== '') {
    return { type, next, tokenHash: record.tokenHash };
  }
  if (typeof record.code === 'string' && record.code !== '' && type === 'recovery') {
    return { type, next, code: record.code };
  }
  return null;
}

/** Path of the landing page, without the locale prefix. */
export const EMAIL_LINK_PATH = '/email-link';

/** Query parameter of the landing page, and form field of its POST: the email type. */
export const EMAIL_LINK_TYPE_PARAM = 'type';

/** Query parameter of the landing page that selects its invalid state. */
export const EMAIL_LINK_ERROR_PARAM = 'error';
export const EMAIL_LINK_INVALID = 'invalid';

/** Where the landing page's form posts. */
export const EMAIL_LINK_ACTION = '/auth/callback';

/** The locale-prefixed landing page URL, in its invalid state when asked. */
export function emailLinkHref(
  locale: string,
  type: EmailLinkType,
  { invalid = false }: { invalid?: boolean } = {}
): string {
  const query = new URLSearchParams({ [EMAIL_LINK_TYPE_PARAM]: type });
  if (invalid) query.set(EMAIL_LINK_ERROR_PARAM, EMAIL_LINK_INVALID);
  return `/${locale}${EMAIL_LINK_PATH}?${query.toString()}`;
}
