import type { MobilePositionMemoryResultRequest } from '@blindfold-chess/features/mobile-api';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { isMobileMemoryPosition } from '@/lib/mobile-api/memory-positions';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  numberField,
  readJsonObject,
  stringField,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { savePositionMemoryResultForUser } from '@/lib/positions/position-memory-result';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { timeZoneFromRequest } from '@/lib/streak/time-zone';

/**
 * Records a finished run on a position-memory problem, featured or the
 * caller's own,
 * ({@link MobilePositionMemoryResultRequest}) for the signed-in user — the
 * web's `savePositionMemoryResult` for a saved position. The position must
 * be one the app offers: as on the web, a run on the built-in presets or a
 * custom FEN earns nothing, and the counts alone cannot tell those apart
 * from a saved position.
 */
export async function POST(request: Request) {
  return withMobileErrors('position-memory/results', async () => {
    const auth = await authorizeMobileRequest(request, {
      rateLimit: RATE_LIMITS.savePracticeResult,
    });
    if (!auth.ok) return auth.response;
    const body = await readJsonObject<keyof MobilePositionMemoryResultRequest>(request);
    const positionId = stringField(body, 'positionId') ?? '';
    if (!(await isMobileMemoryPosition(positionId, auth.user.id)))
      return mobileError('notFound', 404);
    await savePositionMemoryResultForUser(
      auth.user.id,
      {
        correctCount: numberField(body, 'correctCount') ?? 0,
        mistakes: numberField(body, 'mistakes') ?? 0,
      },
      timeZoneFromRequest(request)
    );
    return mobileJson({ success: true });
  });
}

export const OPTIONS = mobilePreflight;
