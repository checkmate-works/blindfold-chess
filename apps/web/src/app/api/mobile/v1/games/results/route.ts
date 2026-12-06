import { evaluateRanksAfterCreate } from '@/lib/db/rank-evaluation';
import { saveAiGameResult } from '@/lib/db/save-game-result';
import { parseAiGameResultReport } from '@/lib/games/ai-game-result-input';
import { authorizeMobileRequest } from '@/lib/mobile-api/auth';
import {
  mobileError,
  mobileJson,
  mobilePreflight,
  readJsonBody,
  withMobileErrors,
} from '@/lib/mobile-api/response';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { timeZoneFromRequest } from '@/lib/streak/time-zone';

/**
 * Grants Exp for a finished AI game played in the app (`{ gameId, result,
 * engine, playerMoveCount, aidedMoveCount, rankEvidence? }`) — the web's
 * `saveGameResult` action. The game itself stays on the device; what is
 * recorded is the grant, keyed by the game's id, so sending the same game
 * again returns the original grant, and, for a win whose `rankEvidence`
 * meets the 1kyu or 1dan game requirement, that requirement as met. The
 * ranks are then evaluated and `grantedRanks` lists the slugs granted (empty
 * otherwise), as the exam route does.
 *
 * The app runs Stockfish only, so a Maia report is refused here rather than
 * granted at Maia's rate. A game with no player moves answers success with
 * no `exp` and writes nothing.
 */
export async function POST(request: Request) {
  return withMobileErrors('games/results', async () => {
    const auth = await authorizeMobileRequest(request, {
      rateLimit: RATE_LIMITS.saveGameResult,
    });
    if (!auth.ok) return auth.response;

    const report = parseAiGameResultReport(await readJsonBody(request));
    if (!report || report.engine.kind !== 'stockfish') {
      return mobileError('invalid_input', 400);
    }
    if (report.playerMoveCount === 0) {
      return mobileJson({ success: true });
    }

    const { exp, recordedGameWin } = await saveAiGameResult({
      userId: auth.user.id,
      ...report,
      activityTimeZone: timeZoneFromRequest(request),
    });
    const granted = recordedGameWin
      ? await evaluateRanksAfterCreate(auth.user.id, 'mobile AI game result')
      : [];
    return mobileJson({
      success: true,
      exp,
      grantedRanks: granted.map((grantedRank) => grantedRank.slug),
    });
  });
}

export const OPTIONS = mobilePreflight;
