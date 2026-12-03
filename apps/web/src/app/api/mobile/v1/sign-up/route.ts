import { SITE_URL } from '@/config';
import { createClient } from '@supabase/supabase-js';

import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { guardByIpRateLimit } from '@/lib/security/rate-limit-ip';
import { registerEmailAccount } from '@/lib/users/email-sign-up';
import { getPasswordValidationError } from '@/lib/validations/password';

/**
 * Registers an email account for the app (`{ email, password }`), with the
 * web sign-up's checks: the per-IP rate limit and the password rules. Answers
 * 200 `{ success: true }`, 422 `password:<reason>` / `signUpFailed`, or 429.
 *
 * The user confirms with a code rather than a link: the app's own Supabase
 * client calls `verifyOtp` with the code from the email, which confirms the
 * address and returns the session in one call, so sign-up ends signed in
 * without leaving the app. Supabase sends one "Confirm signup" template for
 * the web and the app alike, and its `{{ .Token }}` is that code;
 * `signup_client` in the user metadata is what the template reads to show the
 * code only in the app's email (`supabase/templates/confirmation.html`). It
 * stays on the user, so a resent confirmation (`auth.resend` from the app)
 * carries the code too. The link stays in that email as a fallback and still
 * lands on the web's `/auth/callback`.
 *
 * Registration goes through `registerEmailAccount`, the same path as the web
 * sign-up: an earlier unconfirmed registration of the address is deleted and
 * a new user is created, so `signup_client` is set on every registration
 * rather than surviving from an earlier one, and the newest password is the
 * one that counts. Its per-address limit answers 429 like the IP limit.
 *
 * No registration cookie is set (the app keeps no cookies). Opening this
 * registration's link in a browser therefore counts as a confirmation from
 * a browser that did not register: `/auth/callback` replaces the password
 * and asks for a new one, which is intended — the app's own path is the code.
 *
 * Sign-in itself needs no route: the app calls Supabase Auth directly, which
 * rate-limits it there. Sign-up goes through here so the password rules and
 * the redirect stay the web's own.
 */
export async function POST(request: Request) {
  return withMobileErrors('sign-up', async () => {
    if (await guardByIpRateLimit('signUp')) return mobileError('rateLimited', 429);

    const body = (await readJsonBody(request)) as
      { email?: unknown; password?: unknown } | undefined;
    const email = typeof body?.email === 'string' ? body.email.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!email) return mobileError('signUpFailed', 422);

    const passwordError = getPasswordValidationError(password);
    if (passwordError) return mobileError(`password:${passwordError}`, 422);

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );
    const result = await registerEmailAccount(supabase, {
      email,
      password,
      emailRedirectTo: new URL('/auth/callback', SITE_URL).toString(),
      data: { signup_client: 'mobile' },
    });
    if (!result.ok) {
      return mobileError(result.error, result.error === 'rateLimited' ? 429 : 422);
    }
    return mobileJson({ success: true });
  });
}

export const OPTIONS = mobilePreflight;
