'use server';

import { authenticateAndGuard } from '@/lib/auth';
import type { PuzzleResultInput } from '@/lib/positions/puzzle-result';
import { savePuzzleResultForUser } from '@/lib/positions/puzzle-result';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { handleServerActionError } from '@/lib/server-action-error';

export type SavePuzzleResultResponse =
  { success: true; expEventId?: string } | { success: false; error: string };

/**
 * Server Action: grant EXP for a solved puzzle run.
 *
 * Mirrors the position-memory free-play flow. Guards:
 * - Unsolved runs MUST NOT call this action — the caller only invokes it
 *   from the solve path, so `playerMoveCount === 0` is treated as a no-op
 *   early return (no DB write, no auth check) defensively.
 * - Unauthenticated users: returns `{ success: false, error: 'signInRequired' }`.
 *   The caller gracefully skips grant handling for guests.
 *
 * `mistakes` for the EXP calculator combines `incorrectAttempts + peekCount`
 * — wrong submissions and peeks both signal "less than fully unaided", so
 * they share the accuracy ladder. If we want to weight peeks differently
 * later, split here.
 *
 * `timeZone` is the device's time zone (`currentTimeZone()`), which dates the
 * streak's practice day; the server validates it and falls back without it.
 */
export async function savePuzzleResult(
  input: PuzzleResultInput,
  timeZone: string | null = null
): Promise<SavePuzzleResultResponse> {
  try {
    if (Math.round(input.playerMoveCount) <= 0) {
      return { success: true };
    }

    const guardResult = await authenticateAndGuard(RATE_LIMITS.savePracticeResult);
    if ('error' in guardResult) {
      return { success: false, error: guardResult.error };
    }

    const { expEventId } = await savePuzzleResultForUser(guardResult.user.id, input, timeZone);

    return { success: true, expEventId };
  } catch (error) {
    return handleServerActionError(error, '[savePuzzleResult]');
  }
}
