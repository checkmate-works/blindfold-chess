import type { MobileStreakResponse } from '@blindfold-chess/features/mobile-api';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { mobileJson, mobilePreflight, withMobileErrors } from '@/lib/mobile-api/response';
import { getStreakDisplay } from '@/lib/streak/streak-display';
import { timeZoneFromRequest } from '@/lib/streak/time-zone';

export const dynamic = 'force-dynamic';

/**
 * The signed-in member's streak (連続練習日数), counted up to the day their
 * device's time zone (`X-Time-Zone`) is in now. `streak` is `null` when they
 * turned the streak off; the app then shows nothing, the same as below the
 * two days the note needs.
 */
export async function GET(request: Request) {
  return withMobileErrors('streak', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    const streak = await getStreakDisplay(auth.user.id, timeZoneFromRequest(request));
    return mobileJson({ streak } satisfies MobileStreakResponse);
  });
}

export const OPTIONS = mobilePreflight;
