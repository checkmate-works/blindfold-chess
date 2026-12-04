import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import { isMobileMemoryPosition } from '@/lib/mobile-api/memory-positions';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { savePositionMemoryResultForUser } from '@/lib/positions/position-memory-result';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { timeZoneFromRequest } from '@/lib/streak/time-zone';

/**
 * Records a finished run on a featured position-memory problem
 * (`{ positionId, correctCount, mistakes }`) for the signed-in user — the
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
    const body = (await readJsonBody(request)) as Record<string, unknown> | undefined;
    const positionId = typeof body?.positionId === 'string' ? body.positionId : '';
    if (!(await isMobileMemoryPosition(positionId))) return mobileError('notFound', 404);
    const num = (key: string) => (typeof body?.[key] === 'number' ? (body[key] as number) : 0);
    await savePositionMemoryResultForUser(
      auth.user.id,
      { correctCount: num('correctCount'), mistakes: num('mistakes') },
      timeZoneFromRequest(request)
    );
    return mobileJson({ success: true });
  });
}

export const OPTIONS = mobilePreflight;
