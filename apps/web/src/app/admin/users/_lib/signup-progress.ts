/**
 * How far an account got through registration (登録の進み具合). An auth user
 * exists from the moment someone submits the sign-up form or returns from
 * Google / Apple; the registration is complete once a username is chosen,
 * which is what creates the `profiles` row.
 *
 * The two incomplete steps are kept apart because they point at different
 * causes: an unconfirmed address at mail that never arrived, throwaway
 * addresses or bots; a missing username at people leaving the setup form.
 */
export const SIGNUP_PROGRESS_ORDER = ['completed', 'noUsername', 'emailUnconfirmed'] as const;

export type SignupProgress = (typeof SIGNUP_PROGRESS_ORDER)[number];

/**
 * The profile is asked about first: a member who has one is registered,
 * whatever the auth user's confirmation field says.
 */
export function signupProgressOf(
  user: { email_confirmed_at?: string | null },
  hasProfile: boolean
): SignupProgress {
  if (hasProfile) return 'completed';
  return user.email_confirmed_at ? 'noUsername' : 'emailUnconfirmed';
}
