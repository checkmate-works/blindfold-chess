import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonObject,
  stringField,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { recordActivityEvent } from '@/lib/users/activity-log';

/**
 * Records in the activity log that the caller has signed in or is about to
 * sign out (`{ event: 'login' | 'logout' }`), under the web's own action
 * names. The app signs in and out with Supabase Auth directly, so without
 * this report the server never learns of either.
 *
 * It is the app's word: a report lost on the way leaves no entry, and a
 * holder of a session can send one that did not happen. The log is a record
 * for the admin, not a security control, so neither is guarded against
 * beyond the rate limit. A banned member's sign-in is recorded too, as on
 * the web.
 *
 * The insert is awaited because returning a Response ends the request, and
 * the entry is all this request is for. 400 `invalidRequest` for any other
 * event.
 */
export async function POST(request: Request) {
  return withMobileErrors('session-events', async () => {
    const auth = await authorizeMobileRequest(request, {
      rateLimit: RATE_LIMITS.reportSessionEvent,
      allowBanned: true,
    });
    if (!auth.ok) return auth.response;
    const event = stringField(await readJsonObject<'event'>(request), 'event');
    if (event !== 'login' && event !== 'logout') return mobileError('invalidRequest', 400);

    await recordActivityEvent({ userId: auth.user.id, action: event });
    return mobileJson({ success: true });
  });
}

export const OPTIONS = mobilePreflight;
