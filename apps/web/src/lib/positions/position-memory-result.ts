import 'server-only';

import { saveFreePlayResult } from '@/lib/db/save-free-play-result';

import { clampCount } from './clamp-count';

export type PositionMemoryResultInput = {
  /** Pieces placed on the right square. */
  correctCount: number;
  /** Wrong, missing and extra pieces, summed over the run's submissions. */
  mistakes: number;
};

/**
 * The most pieces a legal position holds, so the most an honest run can
 * place correctly. EXP grows with `correctCount`; without the cap a client
 * could report `1e9` and take a huge grant in one request.
 */
const MAX_CORRECT_COUNT = 32;

/**
 * Ceiling on `mistakes`. It only reduces the EXP awarded, so clamping cannot
 * hurt the player; the cap keeps a huge value out of the arithmetic.
 */
const MAX_MISTAKES = 1000;

/**
 * Records a finished single-position position-memory run for `userId`
 * (free-play EXP). The counts are rounded and clamped, and a run with no
 * correct piece records nothing — the calculator's "zero → no grant" rule.
 * The caller has authenticated the user, applied the rate limit and checked
 * that the run was on a saved position (custom FENs earn nothing). Shared by
 * the web's `savePositionMemoryResult` and the mobile API's
 * `POST /api/mobile/v1/position-memory/results`. `activityTimeZone` is the
 * device's time zone as reported, for the streak's practice day.
 */
export async function savePositionMemoryResultForUser(
  userId: string,
  input: PositionMemoryResultInput,
  activityTimeZone: string | null
): Promise<{ expEventId?: string }> {
  const correctCount = clampCount(input.correctCount, MAX_CORRECT_COUNT);
  const mistakes = clampCount(input.mistakes, MAX_MISTAKES);
  if (correctCount === 0) return {};
  const { expEventId } = await saveFreePlayResult({
    userId,
    menuType: 'position_memory',
    correctCount,
    mistakes,
    activityTimeZone,
  });
  return { expEventId };
}
