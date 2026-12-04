/**
 * AI Game Result Persistence (AI対局リザルトの永続化)
 *
 * @description
 * Grants Exp for a completed AI game (Stockfish / Maia) and, for a won game
 * that meets a game requirement (1kyu / 1dan), records that as a `game:` step
 * key — inside one transaction. AI games themselves are NOT persisted
 * server-side — they live in localStorage (web) or AsyncStorage (app). The
 * durable artifacts are the `exp_events` row keyed by the game's id, which
 * both records the grant and provides one-grant-per-game idempotency, and the
 * step keys in `dojo_step_completions`.
 *
 * @design A rank-qualifying win is recorded here, not at publish
 *
 * The game requirements used to be met only by publishing the game, so the
 * evaluator could grade the stored row. A rank should not require handing a
 * game to others, and the app has no publishing at all, so the result report
 * both clients already send carries the evidence the requirements read
 * (`GameWinEvidence`), and `gameWinStepKeys` grades it with the evaluator's own
 * predicates. The caller runs rank evaluation after this commits, as for an
 * exam problem. Publishing still counts as well (`rank-evaluation.ts`).
 *
 * @see {@link ./save-exp.ts} — `grantGameExp` (the underlying Exp writer + daily cap)
 * @see {@link ./save-free-play-result.ts} — the free-play analog this mirrors
 */
import type { GameWinEvidence } from '@blindfold-chess/features/dojo-journey';
import { gameWinStepKeys } from '@blindfold-chess/features/dojo-journey';
import type { ExpInfo, GameExpEngine, GameExpOutcome } from '@blindfold-chess/features/exp';

import { db } from './index';
import { grantGameExp } from './save-exp';
import { dojoStepCompletions } from './schema';

export type AiGameResultInput = {
  userId: string;
  /** The game's client-side UUID — used as the grant's idempotency key. */
  gameId: string;
  result: GameExpOutcome;
  engine: GameExpEngine;
  playerMoveCount: number;
  aidedMoveCount: number;
  /** A won game's evidence for the game requirements; null otherwise. */
  rankEvidence: GameWinEvidence | null;
  /** The member's device time zone, for the streak's practice day. */
  activityTimeZone: string | null;
};

export type AiGameResultOutput = {
  exp: ExpInfo;
  /**
   * Whether this report recorded a game requirement as met, so the caller
   * knows rank evaluation has something new to see.
   */
  recordedGameWin: boolean;
};

/**
 * Saves an AI game result: grants Exp and records the game requirements a won
 * game meets.
 *
 * The caller passes the game's client-side id, which `grantGameExp` uses as
 * `exp_events.source_id`. The result page refetches the grant via
 * `getExpInfoBySource(userId, 'ai_game_result', gameId)`, so no `?grant=`
 * round-trip id needs to be generated — the game id is already stable.
 *
 * Step keys are inserted with `onConflictDoNothing`, so a second qualifying
 * win, or the same report sent again, changes nothing.
 */
export async function saveAiGameResult(input: AiGameResultInput): Promise<AiGameResultOutput> {
  const {
    userId,
    gameId,
    result,
    engine,
    playerMoveCount,
    aidedMoveCount,
    rankEvidence,
    activityTimeZone,
  } = input;
  const stepKeys = result === 'win' && rankEvidence ? gameWinStepKeys(rankEvidence) : [];

  return db.transaction(async (tx) => {
    const exp = await grantGameExp(tx, {
      userId,
      gameId,
      result,
      engine,
      playerMoveCount,
      aidedMoveCount,
      activityTimeZone,
    });

    if (stepKeys.length > 0) {
      await tx
        .insert(dojoStepCompletions)
        .values(stepKeys.map((stepKey) => ({ userId, stepKey })))
        .onConflictDoNothing({ target: [dojoStepCompletions.userId, dojoStepCompletions.stepKey] });
    }

    return { exp, recordedGameWin: stepKeys.length > 0 };
  });
}
