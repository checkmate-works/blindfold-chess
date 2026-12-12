import type { MobileReportResult } from '@blindfold-chess/features/mobile-api';

import { userHasProfile } from '@/lib/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { submitContentReport } from '@/lib/moderation/reports/submit';

/**
 * Files a content report (`MobileReportRequest`) for the signed-in member —
 * the mobile counterpart of the report page's Server Action, calling the same
 * core (`submitContentReport`), so the request-rate limit, the daily quota,
 * the duplicate rule and the visibility check are the web's.
 *
 * The app does not call this yet. It exists so that the screens which will
 * show other members' content in the app can add in-app reporting without
 * the server being reworked; those screens still need their own report UI.
 * No rate limit is passed to `authorizeMobileRequest`: the core charges its
 * own, counting every request.
 *
 * - 403 `profileRequired` — the account has no profile yet (not registered).
 * - 429 `rateLimited` — the hourly request limit or the daily report quota.
 * - 404 `targetNotFound` — missing, deleted, or not visible to this member.
 * - 422 otherwise (`invalidInput`, `detailsRequired`, `detailsTooLong`,
 *   `cannotReportOwnContent`).
 * - 200 `{ success: true, alreadyReported }` — `alreadyReported` is true
 *   when nothing new was recorded (the same content again, or a report still
 *   open on the target).
 */
export async function POST(request: Request) {
  return withMobileErrors('reports', async () => {
    const auth = await authorizeMobileRequest(request);
    if (!auth.ok) return auth.response;
    if (!(await userHasProfile(auth.user.id))) return mobileError('profileRequired', 403);

    const body = (await readJsonBody(request)) as Record<string, unknown> | undefined;
    const result = await submitContentReport({
      reporterId: auth.user.id,
      targetType: body?.targetType,
      targetId: body?.targetId,
      reason: body?.reason,
      details: body?.details,
    });

    if ('error' in result) {
      const status =
        result.error === 'rateLimited' ? 429 : result.error === 'targetNotFound' ? 404 : 422;
      return mobileError(result.error, status);
    }
    const response: MobileReportResult = { success: true, alreadyReported: result.alreadyReported };
    return mobileJson(response);
  });
}

export const OPTIONS = mobilePreflight;
