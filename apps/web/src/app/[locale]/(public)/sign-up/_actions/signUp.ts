'use server';

import { cookies } from 'next/headers';

import { SITE_URL } from '@/config';

import type { ActionResult } from '@/lib/action-types';
import { resolveReturnPath } from '@/lib/auth-return-path';
import { guardByIpRateLimit } from '@/lib/security/rate-limit-ip';
import { createClient } from '@/lib/supabase/server';
import { registerEmailAccount } from '@/lib/users/email-sign-up';
import {
  SIGN_UP_REGISTRATION_COOKIE,
  SIGN_UP_REGISTRATION_COOKIE_OPTIONS,
} from '@/lib/users/sign-up-registration';
import { getPasswordValidationError } from '@/lib/validations/password';

export type SignUpResult = ActionResult;

/**
 * Web email sign-up. On success the id of the registration just created is
 * stored in `SIGN_UP_REGISTRATION_COOKIE`, which is what lets `/auth/callback`
 * sign this browser straight in when it opens the confirmation link (see
 * `@/lib/users/sign-up-registration`).
 */
export async function signUp(
  email: string,
  password: string,
  next?: string
): Promise<SignUpResult> {
  const ipRateLimited = await guardByIpRateLimit('signUp');
  if (ipRateLimited) {
    return ipRateLimited;
  }

  const passwordError = getPasswordValidationError(password);
  if (passwordError) {
    return { error: `password:${passwordError}` };
  }

  // Carry a validated `next` into the confirmation link so the callback lands
  // the new user back on the CTA-gated page after they confirm their email.
  const safeNext = resolveReturnPath(next);
  const callback = new URL('/auth/callback', SITE_URL);
  if (safeNext) callback.searchParams.set('next', safeNext);

  const supabase = await createClient();
  const result = await registerEmailAccount(supabase, {
    email,
    password,
    emailRedirectTo: callback.toString(),
  });

  if (!result.ok) {
    return { error: result.error };
  }

  if (result.userId) {
    (await cookies()).set(
      SIGN_UP_REGISTRATION_COOKIE,
      result.userId,
      SIGN_UP_REGISTRATION_COOKIE_OPTIONS
    );
  }

  return { success: true };
}
