import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { deleteAccount } from '@/lib/users/delete-account';

/**
 * Deletes the signed-in user's account — the app's counterpart of the web's
 * `/mypage/delete-account` action (`deleteOwnAccount`): the same deletion
 * (`deleteAccount`, which documents what happens to each kind of data), the
 * same per-user rate limit, and, as there, refused for a banned account.
 *
 * The app needs its own route because the browser never shares the app's
 * session, and App Store Guideline 5.1.1(v) asks for the deletion to be
 * possible in the app. `deleteAccount` also revokes the account's Sign in
 * with Apple tokens at Apple, which the same guideline expects of an app
 * offering it.
 *
 * No username is required, unlike the web page (which sits behind the
 * username setup gate): an account that never chose one must still be able
 * to leave, and `deleteAccount` handles a user without a `profiles` row.
 *
 * The error codes are `deleteAccount`'s (`failed_to_cancel_subscription`,
 * `failed_to_delete_auth_user`) with status 500; nothing has been deleted
 * when either is returned, so the app may offer to try again. Once the auth
 * user is deleted the answer is always 200, even if a later cleanup step
 * failed: the account is gone either way, and the daily purge cron re-runs
 * the failed step (`deleteAccount` explains how), so neither the app nor the
 * user has anything to retry.
 *
 * Any other throw (the Admin API call itself failing mid-flight, say) answers
 * `withMobileErrors`' 503 `temporarilyUnavailable`. Whether the account was
 * deleted is then unknown, so the app must not tell the user it was not.
 */
export async function DELETE(request: Request) {
  return withMobileErrors('account', async () => {
    const auth = await authorizeMobileRequest(request, { rateLimit: RATE_LIMITS.deleteAccount });
    if (!auth.ok) return auth.response;
    const result = await deleteAccount(auth.user.id);
    if (!result.ok) return mobileError(result.error, 500);
    return mobileJson({ success: true });
  });
}

export const OPTIONS = mobilePreflight;
