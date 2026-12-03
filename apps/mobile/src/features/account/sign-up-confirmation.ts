import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The outcome of confirming the sign-up code.
 *
 * - `ok: true` — the address is confirmed and the session is stored.
 *   `passwordSet` says whether the password typed on the sign-up screen is
 *   now the account's password; `false` only means that step failed after
 *   the confirmation itself succeeded.
 * - `ok: false` — the code was not accepted. `code` is Supabase Auth's
 *   error code (`otp_expired`, `over_request_rate_limit`, …) for the screen
 *   to choose its message.
 */
export type ConfirmSignUpResult =
  { ok: true; passwordSet: boolean } | { ok: false; code: string | undefined };

/**
 * Confirms the sign-up code, then makes the password the user typed on the
 * sign-up screen the account's password.
 *
 * Why the second step exists: the Auth server, when an address that is
 * still unconfirmed is registered again, keeps the password from the first
 * registration and only sends a new confirmation email. Whoever proves they
 * own the mailbox by entering the code would then be signed in to an
 * account whose password somebody else chose. The web closes this on the
 * server, which confirms through its own callback and checks that the
 * browser confirming is the one that registered; the app confirms by
 * calling Supabase Auth directly with `verifyOtp`, so no server sees that
 * step and no such check applies. Instead, right after `verifyOtp` succeeds
 * the app sets the password itself with `updateUser({ password })`, so the
 * only password valid on the confirmed account is the one the person who
 * confirmed it typed. The app still holds that password in memory from the
 * sign-up screen, so the user is not asked to choose it again. The Auth
 * server, on a password change made with the user's own session, also
 * revokes every session except that one, which ends any session opened
 * with the earlier password.
 *
 * `same_password` counts as set: it is the answer for the ordinary sign-up,
 * where the address was registered once and the account's password already
 * is the typed one.
 *
 * A failed password update is tried once more and then reported as
 * `{ ok: true, passwordSet: false }` rather than as a failure: the address
 * is confirmed and the code is used up, so failing here would leave the
 * user on a code screen that can no longer succeed.
 */
export async function confirmSignUpCode(
  auth: Pick<SupabaseClient["auth"], "verifyOtp" | "updateUser">,
  input: { email: string; token: string; password: string },
): Promise<ConfirmSignUpResult> {
  const { error: verifyError } = await auth.verifyOtp({
    email: input.email,
    token: input.token,
    type: "email",
  });
  if (verifyError) return { ok: false, code: verifyError.code };

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { error } = await auth.updateUser({ password: input.password });
      if (!error || error.code === "same_password") {
        return { ok: true, passwordSet: true };
      }
      lastError = error;
    } catch (thrown) {
      lastError = thrown;
    }
  }
  console.warn(
    "[sign-up] the code was confirmed but setting the password failed",
    lastError,
  );
  return { ok: true, passwordSet: false };
}
