import type { ExpInfo } from '@blindfold-chess/features/exp';
import type { GameStats } from '@blindfold-chess/features/game-record';
import { currentTimeZone } from '@blindfold-chess/features/streak';
import type { FinalGameOutcome } from '@blindfold-chess/types';

import type { GrantedRank } from '@/lib/db/data/ranks';
import type { EngineConfig } from '@/lib/engines';
import type { FinishedGameEvidence } from '@/lib/games/guest-promotion';
import { buildRankEvidence } from '@/lib/games/rank-evidence';
import { captureError } from '@/lib/sentry/capture-error';

import { saveGameResult } from '../result/_actions/save-game-result';

/** What a report granted: no ranks and no Exp for most repeated reports. */
export type GameResultGrant = {
  grantedRanks: GrantedRank[];
  /** The Exp, with the level it leaves the player at. */
  exp: ExpInfo | null;
};

/**
 * Report a finished AI game to the server, which grants its Exp and grades a
 * win's evidence for the 1kyu and 1dan game requirements, and return what it
 * granted. `saveGameResult` is idempotent on (source, gameId), so the play
 * screen and the result screen can both report the same game.
 *
 * Never rejects: a failed report must not break the finished screen, which
 * then shows no Exp and no announcement (`null` here). A report that threw
 * still reaches Sentry under `reporter`, so a systemic failure is seen.
 */
export async function reportGameResult({
  gameId,
  evidence,
  engine,
  stats,
  reporter,
}: {
  gameId: string;
  evidence: FinishedGameEvidence & { result: FinalGameOutcome };
  engine: EngineConfig;
  stats: GameStats;
  /** The hook that reports, for the error's label. */
  reporter: string;
}): Promise<GameResultGrant | null> {
  const rankEvidence = buildRankEvidence(evidence);
  try {
    const response = await saveGameResult(
      {
        gameId,
        result: evidence.result,
        engine,
        playerMoveCount: stats.totalMoves,
        aidedMoveCount: stats.aidedMoves,
        ...(rankEvidence ? { rankEvidence } : {}),
      },
      currentTimeZone()
    );
    if (!response.success) return null;
    return { grantedRanks: response.grantedRanks ?? [], exp: response.exp ?? null };
  } catch (error) {
    captureError(error, `[${reporter}] saveGameResult`);
    return null;
  }
}
