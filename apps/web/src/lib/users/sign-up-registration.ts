/**
 * The browser-side half of tying an email confirmation to the registration
 * that this browser created.
 *
 * @description
 * When the web sign-up succeeds, the user id of the registration it just
 * created is stored in an httpOnly cookie ({@link SIGN_UP_REGISTRATION_COOKIE}).
 * The `type=signup` leg of `/auth/callback` lets the confirmed user straight in
 * — signed in, with the password typed at registration — only when that cookie
 * holds the id of the user the link confirmed. Any other confirmation (another
 * browser, a mail app's in-app browser, a link from a registration started in
 * the mobile app, a registration from before this cookie existed) still
 * confirms the address, but the registration's password is replaced before the
 * visitor gets anywhere and they choose a new one on `/reset-password` in
 * {@link AFTER_SIGN_UP_MODE}.
 *
 * @design Why a cookie, and why it proves anything
 *
 * Every registration for an unconfirmed address deletes the earlier
 * unconfirmed registration and creates a new auth user
 * (`registerEmailAccount` in `@/lib/users/email-sign-up`), so the newest
 * registration's password is the one the confirmed account would carry. On
 * its own that means "whoever registered last owns the password": if someone
 * else re-registers the address between the owner's registration and the
 * owner opening the latest confirmation email, the owner's click would
 * activate the other party's password. Because each registration gets a fresh
 * user id, "this browser holds the id of the user being confirmed" is the same
 * as "this browser typed the password that is about to become valid". A
 * nonce in the user metadata would also work but stays inside every JWT the
 * account is ever issued and needs cleaning up afterwards; the cookie expires
 * on its own.
 *
 * The comparison is equality of ids, so the cookie's lifetime only decides
 * how long a legitimate registrant keeps the direct path; it never widens
 * what is accepted.
 *
 * Not `server-only`: constants and plain values only, so the client form and
 * its tests can read {@link AFTER_SIGN_UP_MODE} too.
 */

/** Cookie holding the auth user id of the registration this browser created. */
export const SIGN_UP_REGISTRATION_COOKIE = 'bfc_signup_registration';

/**
 * Options for {@link SIGN_UP_REGISTRATION_COOKIE}. Deleting the cookie must use
 * the same `path`.
 *
 * - `httpOnly`: page scripts have no reason to read it.
 * - `path: '/auth/callback'`: the only route that reads it, so it is not sent
 *   with any other request.
 * - `maxAge` of one day: resending the confirmation email extends the life of
 *   the same registration's link beyond the one hour a single link lives, so
 *   the cookie has to outlast several of those. Holding it longer does not
 *   loosen the check, which is an exact id match.
 */
export const SIGN_UP_REGISTRATION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/auth/callback',
  maxAge: 60 * 60 * 24,
} as const;

/** Query parameter of `/reset-password` that selects its mode. */
export const RESET_PASSWORD_MODE_PARAM = 'mode';

/**
 * `/reset-password` mode for a confirmation that did not come from the
 * registering browser: the address is confirmed and the visitor is signed in,
 * but the registration's password has been replaced, so they choose their
 * password here before continuing to the username setup.
 */
export const AFTER_SIGN_UP_MODE = 'after-sign-up';
