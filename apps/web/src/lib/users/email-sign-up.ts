/**
 * Email + password registration, shared by the web sign-up action and the
 * mobile sign-up route.
 *
 * @description
 * Every registration first deletes the address's earlier registrations that
 * were never confirmed (and are safe to discard, see
 * {@link findDiscardableRegistrations}), then calls the Auth server's
 * `signUp`. The result is that the password and metadata of the newest
 * registration are the ones the account will have once it is confirmed.
 *
 * @design Why replace instead of re-registering
 *
 * The Auth server answers a repeated `signUp` for an unconfirmed address with
 * the same user and resends the confirmation email, but it keeps the password
 * and the user metadata of the *first* registration. A person who mistyped
 * their password, or a second person who registered the same address, would
 * otherwise confirm an account whose password they never chose.
 *
 * Rejected alternative: rewriting the unconfirmed user's password through the
 * Admin API. The Auth server clears the pending confirmation token when it
 * does that (the link in the email stops working), it revokes every session
 * of the user, and the metadata would still need a separate update.
 *
 * Deleting is safe because an unconfirmed registration cannot sign in (email
 * confirmation is required), so it has never had a session and owns no data.
 * The deletion is a hard delete, which lets the following `signUp` create a
 * fresh user with a new id, the new password and the new metadata; the
 * previous confirmation link is invalidated with it. Because each
 * registration gets a new id, the web can tie a confirmation to the browser
 * that registered (`@/lib/users/sign-up-registration`).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { sql } from 'drizzle-orm';
import 'server-only';
import { z } from 'zod';

import { db } from '@/lib/db';
import type { DbTx } from '@/lib/db/types';
import { EMAIL_RATE_LIMITS, checkEmailRateLimitGuard } from '@/lib/security/rate-limit-ip';
import { captureError } from '@/lib/sentry/capture-error';
import { createAdminClient } from '@/lib/supabase/admin';

export type EmailSignUpResult =
  | { ok: true; userId: string | null }
  | { ok: false; error: 'rateLimited' | 'password:weak' | 'signUpFailed' };

/** Prefix of the advisory-lock key, so it cannot collide with other `hashtext` locks. */
const SIGN_UP_LOCK_PREFIX = 'email-sign-up:';

function normalizeEmail(email: string): string {
  return email.toLowerCase().trim();
}

const discardableRowsSchema = z.array(z.object({ id: z.string() }));

/**
 * Ids of the auth users registered with `email` that may be hard-deleted
 * before a new registration of that address.
 *
 * Every condition exists to keep something out:
 *
 * - `email_confirmed_at is null` / `last_sign_in_at is null`: a confirmed or
 *   ever-signed-in account is a real account, never a leftover registration.
 * - `banned_until is null`: deleting a banned registration would lift the ban
 *   on the address, since the next registration starts unbanned.
 * - `deleted_at is null`: soft-deleted accounts belong to the account-deletion
 *   flow and its purge.
 * - `invited_at is null`: an invited user was created by an administrator.
 * - `is_sso_user` / `is_anonymous` not true: neither came from the email
 *   sign-up.
 * - no identity other than `email`: an OAuth provider can hand back an
 *   address it has not verified, which leaves an unconfirmed email on a user
 *   who signs in through that provider.
 * - no `public.profiles` row: anything that reached onboarding owns data.
 *
 * Reads only, without row locks: the Auth server writes these rows itself, so
 * a `for update` here would stall its own deletion and sign-up. Concurrent
 * registrations are serialised by the advisory lock in
 * {@link registerEmailAccount} instead.
 */
async function findDiscardableRegistrations(tx: DbTx, email: string): Promise<string[]> {
  const rows = await tx.execute(sql`
    select u.id::text as id
    from auth.users u
    where lower(u.email) = ${normalizeEmail(email)}
      and u.email_confirmed_at is null
      and u.last_sign_in_at is null
      and u.banned_until is null
      and u.deleted_at is null
      and u.invited_at is null
      and u.is_sso_user is not true
      and u.is_anonymous is not true
      and not exists (
        select 1 from auth.identities i
        where i.user_id = u.id and i.provider <> 'email'
      )
      and not exists (
        select 1 from public.profiles p
        where p.id = u.id
      )
  `);
  return discardableRowsSchema.parse(Array.from(rows)).map((row) => row.id);
}

/**
 * Hard-delete each registration; `false` as soon as one cannot be deleted.
 * Carrying on past a failed deletion would leave the earlier registration's
 * password in place, so the caller fails the sign-up instead.
 */
async function discardRegistrations(ids: string[]): Promise<boolean> {
  if (ids.length === 0) return true;
  const admin = createAdminClient();
  for (const id of ids) {
    try {
      // No second argument: a hard delete, so the next `signUp` creates a new user.
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) {
        captureError(error, '[email-sign-up] failed to delete an unconfirmed registration');
        return false;
      }
    } catch (error) {
      captureError(error, '[email-sign-up] failed to delete an unconfirmed registration');
      return false;
    }
  }
  return true;
}

/**
 * Register `email` with `password`, replacing the address's earlier
 * unconfirmed registration (see the module documentation for why).
 *
 * Order matters:
 *
 * 1. The per-address bucket `EMAIL_RATE_LIMITS.signUp` is consumed before
 *    anything about the address is read, so whether this answers
 *    `rateLimited` never depends on whether the address is registered.
 * 2. A transaction-scoped advisory lock keyed on the normalised address is
 *    taken, and steps 3–4 run while it is held. Without it, two concurrent
 *    registrations could both delete the old user and the later `signUp`
 *    would land on the earlier one's fresh user, which reproduces the "first
 *    password wins" behaviour, and the id it returns would look like its own
 *    registration. (Rejected alternative: a marker in the user metadata to
 *    detect that case; it would stay in every JWT and need retry logic.) The
 *    lock is released at commit, so it is safe behind a transaction-mode
 *    pooler; nothing else is locked, because the Auth server writes the same
 *    rows from its own connections.
 * 3. Discardable registrations are deleted. A failed deletion fails the
 *    sign-up with `signUpFailed`.
 * 4. `signUp` runs with the caller's client.
 *
 * `userId` is the id the Auth server returns. For an address that is already
 * confirmed, that is an id that does not exist (or the call fails); no
 * confirmation can follow from it, so callers need not tell the cases apart.
 */
export async function registerEmailAccount(
  supabase: Pick<SupabaseClient, 'auth'>,
  input: {
    email: string;
    password: string;
    emailRedirectTo: string;
    data?: Record<string, unknown>;
  }
): Promise<EmailSignUpResult> {
  const { email, password, emailRedirectTo, data } = input;

  if (await checkEmailRateLimitGuard(email, 'signUp', EMAIL_RATE_LIMITS.signUp)) {
    return { ok: false, error: 'rateLimited' };
  }

  return db.transaction(async (tx): Promise<EmailSignUpResult> => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${SIGN_UP_LOCK_PREFIX + normalizeEmail(email)}))`
    );

    const discardable = await findDiscardableRegistrations(tx, email);
    if (!(await discardRegistrations(discardable))) {
      return { ok: false, error: 'signUpFailed' };
    }

    const result = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo, data },
    });
    if (result.error) {
      return {
        ok: false,
        error: result.error.code === 'weak_password' ? 'password:weak' : 'signUpFailed',
      };
    }
    return { ok: true, userId: result.data.user?.id ?? null };
  });
}
