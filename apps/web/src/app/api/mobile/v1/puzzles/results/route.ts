import type { MobilePuzzleResultRequest } from '@blindfold-chess/features/mobile-api';

import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileJson,
  mobilePreflight,
  numberField,
  readJsonObject,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { savePuzzleResultForUser } from '@/lib/positions/puzzle-result';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { timeZoneFromRequest } from '@/lib/streak/time-zone';

/**
 * Records a solved puzzle ({@link MobilePuzzleResultRequest}) for the
 * signed-in user — the web's `savePuzzleResult`.
 */
export async function POST(request: Request) {
  return withMobileErrors('puzzles/results', async () => {
    const auth = await authorizeMobileRequest(request, {
      rateLimit: RATE_LIMITS.savePracticeResult,
    });
    if (!auth.ok) return auth.response;
    const body = await readJsonObject<keyof MobilePuzzleResultRequest>(request);
    await savePuzzleResultForUser(
      auth.user.id,
      {
        playerMoveCount: numberField(body, 'playerMoveCount') ?? 0,
        incorrectAttempts: numberField(body, 'incorrectAttempts') ?? 0,
        peekCount: numberField(body, 'peekCount') ?? 0,
      },
      timeZoneFromRequest(request)
    );
    return mobileJson({ success: true });
  });
}

export const OPTIONS = mobilePreflight;
