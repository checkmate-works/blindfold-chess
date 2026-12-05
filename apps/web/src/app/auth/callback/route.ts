import { cookies } from 'next/headers';
import { NextResponse, after } from 'next/server';

import type { Session } from '@supabase/supabase-js';
import { randomBytes, randomInt } from 'node:crypto';

import { applyAdsHiddenCookieValue } from '@/lib/ads/ads-hidden-cookie';
import { computeAdsHiddenValueForUser } from '@/lib/ads/ads-hidden-cookie-compute';
import { rememberAppleRefreshToken } from '@/lib/apple/refresh-tokens';
import { getOptionalUser } from '@/lib/auth';
import { postSignInPath, withReturnPath } from '@/lib/auth-return-path';
import { isValidOrigin } from '@/lib/csrf';
import { getLocaleFromRequest } from '@/lib/locale';
import { captureError } from '@/lib/sentry/capture-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import {
  LINK_RETURN_PARAM,
  type LinkReturnProvider,
  SIGN_IN_PROVIDER_APPLE,
  SIGN_IN_PROVIDER_PARAM,
  accountPageHref,
  readLinkReturnProvider,
} from '@/lib/users/account-page-notice';
import { logActivityEvent } from '@/lib/users/activity-log';
import {
  EMAIL_LINK_COOKIE,
  EMAIL_LINK_COOKIE_OPTIONS,
  EMAIL_LINK_TYPE_PARAM,
  type EmailLinkType,
  type ParkedEmailLink,
  emailLinkHref,
  parseEmailLink,
  readEmailLink,
  readEmailLinkType,
  serializeEmailLink,
} from '@/lib/users/email-link';
import {
  AFTER_SIGN_UP_MODE,
  RESET_PASSWORD_MODE_PARAM,
  SIGN_UP_REGISTRATION_COOKIE,
  SIGN_UP_REGISTRATION_COOKIE_OPTIONS,
} from '@/lib/users/sign-up-registration';
import { getViewerProfile } from '@/lib/users/viewer-profile';

/**
 * Auth callback handler.
 *
 * `GET` handles:
 * 1. OAuth `code` — exchanges authorization code for session (existing flow)
 * 2. `link=google|apple` + `code` / `error_code` — the return leg of "Add a Google account" /
 *    "Add an Apple account" (`linkIdentity`) on the account page. Not a sign-in: both outcomes
 *    go back to the account page with a notice (`accountPageHref`).
 * 3. An email link (`token_hash` + `type=signup|recovery|email_change`, or `code` +
 *    `type=recovery`) — not used here. It is parked in a cookie and the visitor is sent to
 *    the landing page, whose button posts it back ({@link parkEmailLink}; why, in
 *    `@/lib/users/email-link`).
 *
 * `POST` (the landing page's button) uses the parked email link:
 * - `type=signup` — verifies the sign-up confirmation. Signs in directly only
 *   when the registration cookie names the confirmed user (the browser that registered);
 *   otherwise the registration's password is replaced and the visitor chooses a new one on
 *   `/reset-password` ({@link handleSignUpConfirmation}).
 * - `type=recovery` — verifies the recovery OTP (or exchanges the PKCE code) and goes to
 *   `/reset-password`
 * - `type=email_change` — verifies email change OTP. Both the old and the new
 *   address get a link; the first one opened is accepted without a session, the second
 *   completes the change and issues one. Each lands on the account page with a notice.
 *
 * A link that cannot be used goes to {@link emailLinkFailure}.
 *
 * After an Apple sign-in (`provider=apple`, set by the Apple button) or an Apple link, the
 * Apple refresh token Supabase hands back is kept so that account deletion can revoke it
 * at Apple ({@link keepAppleRefreshToken}).
 *
 * Note: The login session is established here (via exchangeCodeForSession or verifyOtp)
 * BEFORE the user sets their username. This is because the OAuth
 * authorization code is single-use and short-lived — if we don't
 * exchange it immediately, we lose the user's identity entirely.
 *
 * Users without a profile are redirected to the username setup page,
 * and the protected layout guard prevents access to other pages
 * until onboarding is complete.
 */

async function handleSuccessfulAuth(
  userId: string,
  locale: string,
  origin: string,
  next: string | null
): Promise<NextResponse> {
  logActivityEvent({
    userId,
    action: 'login',
  });

  const [profile, adsHiddenValue] = await Promise.all([
    getViewerProfile(userId),
    // Initialize the `bfc_ads_hidden` cookie based on the freshly-signed-in
    // user's entitlement state. Subsequent visits refresh this cookie via
    // `getSessionUser()` (called by `AuthProvider` on every mount) and via
    // the request proxy (`apps/web/src/proxy.ts`) on `/mypage/subscription`
    // — including the Stripe success landing. See
    // `@/lib/ads/ads-hidden-cookie.ts` for the overall no-flash flow.
    //
    // A transient failure here (DB blip, Supabase timeout) is isolated so
    // sign-in still succeeds: the cookie is deleted (null), the user sees
    // ads for their first few page loads, and the next `getSessionUser()`
    // call self-corrects the state. The error is reported to Sentry so the
    // regression is observable.
    computeAdsHiddenValueForUser(userId).catch((error) => {
      captureError(error, '[auth/callback] failed to compute the ads-hidden cookie');
      return null;
    }),
  ]);

  const destination = postSignInPath({ locale, next, hasProfile: profile !== null });
  const response = NextResponse.redirect(new URL(destination, origin));
  applyAdsHiddenCookieValue(response.cookies, adsHiddenValue);
  return response;
}

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Keep the Apple refresh token of a session that came from Apple, once the
 * response has gone out (`after`): it costs a round trip to Apple, which the
 * redirect does not wait for. Never fails the sign-in: without the token the
 * account works as before, and only its revocation at deletion is lost.
 */
function keepAppleRefreshToken(session: Session): void {
  const refreshToken = session.provider_refresh_token;
  if (!refreshToken) return;
  after(async () => {
    try {
      const outcome = await rememberAppleRefreshToken({
        userId: session.user.id,
        identities: session.user.identities,
        refreshToken,
      });
      if (outcome === 'rejected' || outcome === 'notOwnIdentity') {
        captureError(
          new Error(`Apple refresh token not kept: ${outcome}`),
          '[auth/callback] Apple refresh token not kept'
        );
      }
    } catch (error) {
      captureError(error, '[auth/callback] failed to keep the Apple refresh token');
    }
  });
}

/**
 * Email change confirmation. With `double_confirm_changes` on, the old and the
 * new address each get an `email_change` link, and the change completes only
 * once both have been opened.
 *
 * The first link verifies without issuing a session; the second completes the
 * change and does. The links are often opened on a device other than the one
 * that started the change (a phone's mail app), so a visitor without a
 * session is sent through sign-in with the account page as the return path
 * instead of being bounced to a generic error.
 */
async function handleEmailChangeOtp(
  supabase: ServerSupabase,
  tokenHash: string,
  locale: string,
  origin: string
): Promise<NextResponse> {
  const { error, data } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: 'email_change',
  });
  if (error) {
    return emailLinkFailure('email_change', locale, origin);
  }
  if (data.session) {
    logActivityEvent({ userId: data.session.user.id, action: 'change_email' });
    return NextResponse.redirect(`${origin}${accountPageHref(locale, 'emailChangeDone')}`);
  }
  const pending = accountPageHref(locale, 'emailChangePending');
  if (await getOptionalUser()) {
    return NextResponse.redirect(`${origin}${pending}`);
  }
  return NextResponse.redirect(`${origin}${withReturnPath(`/${locale}/sign-in`, pending)}`);
}

/**
 * A password nobody knows, used to invalidate the one typed at registration.
 * 256 random bits, plus one letter and one digit so it always satisfies the
 * Auth server's `letters_digits` password requirement.
 */
function unguessablePassword(): string {
  const letter = String.fromCharCode('a'.charCodeAt(0) + randomInt(26));
  return `${randomBytes(32).toString('base64url')}${letter}${randomInt(10)}`;
}

/**
 * Email sign-up confirmation (`token_hash` + `type=signup`).
 *
 * The link proves that whoever opened it controls the mailbox. It does not
 * prove that they are the person who typed the registration's password. The
 * two are tied together by the registration cookie
 * (`@/lib/users/sign-up-registration`): the web sign-up stores the id of the
 * user it created, and every registration of an unconfirmed address creates
 * a new user, so a matching id means this browser typed the password that is
 * about to become valid.
 *
 * - Cookie matches the confirmed user → signed in as before
 *   ({@link handleSuccessfulAuth}), honouring `next`.
 * - Anything else (no cookie: another browser, a mail app's in-app browser, a
 *   registration started in the mobile app, a registration from before the
 *   cookie existed; or a different id) → the confirmation stands, but
 *   the registration's password is replaced with {@link unguessablePassword}
 *   through `updateUser` on the session the confirmation just issued, and
 *   the visitor is sent to `/reset-password` in `AFTER_SIGN_UP_MODE` to
 *   choose their own. `next` is dropped: a new user goes to the username
 *   setup afterwards either way, just as `postSignInPath` does.
 *
 * Why `updateUser` on the user's own session: the Auth server keeps the
 * session that makes the call and revokes every other session of the user,
 * so one call both disables the registration password and signs out anyone
 * who used it, while the confirming visitor stays signed in. A session that
 * was just issued by the confirmation is recent enough that the Auth
 * server's "secure password change" reauthentication does not apply.
 *
 * Rejected alternatives: replacing the password before confirming is not
 * possible (an Admin API password change on an unconfirmed user clears the
 * pending confirmation token, so the link stops working); replacing it
 * through the Admin API after confirming revokes the confirming visitor's
 * session too and would need a new one to be minted; refusing confirmations
 * from other browsers would lock out the many people whose mail app opens
 * links in its own browser.
 *
 * If `updateUser` fails, the registration password must still not stay
 * valid: the Admin API replaces it (which revokes every session, the
 * confirming visitor's included), the local session cookies are cleared, and
 * the visitor lands on the sign-in error. They can use "forgot password".
 *
 * Remaining window, accepted: between the confirmation and the `updateUser`
 * call (tens of milliseconds), the registration password is valid. A session
 * created with it in that window is revoked by the `updateUser` call. Closing
 * the window entirely would mean checking the confirmation token ourselves
 * before letting the Auth server confirm, which depends on the Auth server's
 * internal token storage (`auth.users.confirmation_token`,
 * `auth.one_time_tokens`) and would break silently when that changes.
 *
 * The registration cookie is cleared once the confirmation has gone through,
 * whichever branch is taken.
 */
async function handleSignUpConfirmation(
  supabase: ServerSupabase,
  tokenHash: string,
  locale: string,
  origin: string,
  next: string | null
): Promise<NextResponse> {
  const { error, data } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: 'signup',
  });
  if (error || !data.session) {
    return emailLinkFailure('signup', locale, origin);
  }

  const userId = data.session.user.id;
  const registrationId = (await cookies()).get(SIGN_UP_REGISTRATION_COOKIE)?.value;
  const response =
    registrationId === userId
      ? await handleSuccessfulAuth(userId, locale, origin, next)
      : await replaceRegistrationPassword(supabase, userId, locale, origin);
  response.cookies.delete({
    name: SIGN_UP_REGISTRATION_COOKIE,
    path: SIGN_UP_REGISTRATION_COOKIE_OPTIONS.path,
  });
  return response;
}

/**
 * The "anything else" branch of {@link handleSignUpConfirmation}: make the
 * registration password unusable and send the visitor to choose their own.
 */
async function replaceRegistrationPassword(
  supabase: ServerSupabase,
  userId: string,
  locale: string,
  origin: string
): Promise<NextResponse> {
  const { error } = await supabase.auth.updateUser({ password: unguessablePassword() });
  if (!error) {
    logActivityEvent({ userId, action: 'login' });
    const destination = new URL(`/${locale}/reset-password`, origin);
    destination.searchParams.set(RESET_PASSWORD_MODE_PARAM, AFTER_SIGN_UP_MODE);
    return NextResponse.redirect(destination);
  }

  captureError(error, '[auth/callback] failed to replace the registration password');
  try {
    const { error: adminError } = await createAdminClient().auth.admin.updateUserById(userId, {
      password: unguessablePassword(),
    });
    if (adminError) {
      captureError(adminError, '[auth/callback] failed to replace the registration password');
    }
  } catch (adminError) {
    captureError(adminError, '[auth/callback] failed to replace the registration password');
  }
  await supabase.auth.signOut({ scope: 'local' });
  return NextResponse.redirect(`${origin}/${locale}/sign-in?error=auth_callback_error`);
}

/**
 * Return leg of "Add a Google account" / "Add an Apple account" (`linkIdentity`).
 *
 * The auth server comes back with `code` on success and `error_code` on
 * failure. An account that is already linked — to this account or to
 * another one — is `identity_already_exists` in both cases. Exchanging the
 * success `code` only re-issues a session for the same user, so no `login`
 * activity is recorded.
 */
async function handleLinkReturn(
  supabase: ServerSupabase,
  provider: LinkReturnProvider,
  searchParams: URLSearchParams,
  locale: string,
  origin: string
): Promise<NextResponse> {
  const code = searchParams.get('code');
  if (searchParams.get('error') || searchParams.get('error_code') || !code) {
    const notice =
      searchParams.get('error_code') === 'identity_already_exists' ? 'linkDuplicate' : 'linkFailed';
    return NextResponse.redirect(`${origin}${accountPageHref(locale, notice)}`);
  }
  const { error, data } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(`${origin}${accountPageHref(locale, 'linkFailed')}`);
  }
  logActivityEvent({
    userId: data.session.user.id,
    action: 'link_identity',
    metadata: { provider },
  });
  if (provider === 'apple') {
    keepAppleRefreshToken(data.session);
  }
  return NextResponse.redirect(
    `${origin}${accountPageHref(locale, provider === 'apple' ? 'linkedApple' : 'linkedGoogle')}`
  );
}

/**
 * Where an email link that could not be used goes.
 *
 * Sign-up and recovery links end on the landing page's invalid state, which
 * shows the failure to signed-in and signed-out visitors alike and points at
 * sending a new email. The sign-in page is not a fit: it sends a signed-in
 * visitor on with an "already signed in" toast and drops the error.
 * Email-change links already report to the account page when signed in, and
 * a signed-out visitor stays on the sign-in error, where it is shown.
 */
async function emailLinkFailure(
  type: EmailLinkType,
  locale: string,
  origin: string
): Promise<NextResponse> {
  if (type === 'email_change') {
    if (await getOptionalUser()) {
      return NextResponse.redirect(`${origin}${accountPageHref(locale, 'emailChangeLinkInvalid')}`);
    }
    return NextResponse.redirect(`${origin}/${locale}/sign-in?error=auth_callback_error`);
  }
  return NextResponse.redirect(`${origin}${emailLinkHref(locale, type, { invalid: true })}`);
}

/**
 * The `GET` of an email link: keep the credential for the button press and
 * show the landing page. Does not call the auth server, so the same link can
 * be requested any number of times; a newer link replaces an older one.
 *
 * The redirect is relative, so the browser stays on the host it opened the
 * link on: the parked cookie belongs to that host, and the button's POST must
 * come from it. `request.url` does not always name that host (`next dev`
 * reports `localhost` for a request to `chess.localhost`).
 */
function parkEmailLink(link: ParkedEmailLink, locale: string): NextResponse {
  const response = new NextResponse(null, {
    status: 303,
    headers: { location: emailLinkHref(locale, link.type) },
  });
  response.cookies.set(EMAIL_LINK_COOKIE, serializeEmailLink(link), EMAIL_LINK_COOKIE_OPTIONS);
  return response;
}

/** The landing page's button press: use the parked credential. */
async function consumeEmailLink(
  supabase: ServerSupabase,
  link: ParkedEmailLink,
  locale: string,
  origin: string
): Promise<NextResponse> {
  if (link.code !== undefined) {
    const { error } = await supabase.auth.exchangeCodeForSession(link.code);
    if (error) return emailLinkFailure(link.type, locale, origin);
    return NextResponse.redirect(`${origin}/${locale}/reset-password`);
  }
  switch (link.type) {
    case 'signup':
      return handleSignUpConfirmation(supabase, link.tokenHash, locale, origin, link.next);
    case 'email_change':
      return handleEmailChangeOtp(supabase, link.tokenHash, locale, origin);
    case 'recovery': {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: link.tokenHash,
        type: 'recovery',
      });
      if (error) return emailLinkFailure('recovery', locale, origin);
      return NextResponse.redirect(`${origin}/${locale}/reset-password`);
    }
  }
}

/**
 * The same redirect as a 303. A 307 from a POST makes the browser POST to
 * the destination too. Headers are copied whole, so cookies set on the
 * original response (the registration cookie's deletion, the ads-hidden
 * cookie) carry over. A destination on this site is made relative, for the
 * reason {@link parkEmailLink} gives: the session the POST just issued
 * belongs to the host the browser is on.
 */
function seeOther(response: NextResponse, origin: string): NextResponse {
  const headers = new Headers(response.headers);
  const location = headers.get('location');
  if (location?.startsWith(`${origin}/`)) {
    headers.set('location', location.slice(origin.length));
  }
  return new NextResponse(null, { status: 303, headers });
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const locale = await getLocaleFromRequest();
  const next = searchParams.get('next');

  const emailLink = readEmailLink(searchParams);
  if (emailLink) {
    return parkEmailLink(emailLink, locale);
  }

  const supabase = await createClient();

  const linkProvider = readLinkReturnProvider(searchParams.get(LINK_RETURN_PARAM));
  if (linkProvider) {
    return handleLinkReturn(supabase, linkProvider, searchParams, locale, origin);
  }

  // Handle OAuth / PKCE code exchange
  if (code) {
    const { error, data } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      if (searchParams.get(SIGN_IN_PROVIDER_PARAM) === SIGN_IN_PROVIDER_APPLE) {
        keepAppleRefreshToken(data.session);
      }

      return handleSuccessfulAuth(data.session.user.id, locale, origin, next);
    }
  }

  // Redirect to sign-in page with error indicator
  return NextResponse.redirect(`${origin}/${locale}/sign-in?error=auth_callback_error`);
}

/**
 * The landing page's button: use the email link parked by `GET`.
 *
 * The parked cookie is cleared whatever the outcome, so a second press (or a
 * replayed request) finds nothing and lands on the invalid state instead of
 * spending anything. Without the cookie, the form's `type` field picks which
 * invalid state to show. A cross-site POST is refused like `/auth/logout`'s:
 * it would let another site sign the visitor in with a token of its choosing.
 */
export async function POST(request: Request) {
  if (!isValidOrigin(request)) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }

  const { origin } = new URL(request.url);
  const locale = await getLocaleFromRequest();
  const link = parseEmailLink((await cookies()).get(EMAIL_LINK_COOKIE)?.value);

  let response: NextResponse;
  if (link) {
    response = await consumeEmailLink(await createClient(), link, locale, origin);
  } else {
    const form = await request.formData().catch(() => null);
    const type = readEmailLinkType(form?.get(EMAIL_LINK_TYPE_PARAM)) ?? 'recovery';
    response = await emailLinkFailure(type, locale, origin);
  }
  response.cookies.delete({ name: EMAIL_LINK_COOKIE, path: EMAIL_LINK_COOKIE_OPTIONS.path });
  return seeOther(response, origin);
}
