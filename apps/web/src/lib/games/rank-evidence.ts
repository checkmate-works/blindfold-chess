import { normalizePlaySettings } from '@blindfold-chess/features/game-record';

import type { FinishedGameEvidence } from './guest-promotion';
import type {
  GamePlaySettings,
  OperationTotals,
  PreferenceChangeLogEntry,
} from './saved-game-types';

/**
 * The `rankEvidence` a won game's result report carries: what the server
 * grades against the 1kyu / 1dan game requirements (`parseGameWinEvidence`),
 * plus the game's length in half-moves, which bounds where a settings change
 * may be anchored.
 */
export type RankEvidenceReport = {
  moveCount: number;
  /** The start-of-game settings snapshot, reduced to its display keys. */
  playSettings: GamePlaySettings;
  /**
   * The mid-game preference change log exactly as the game recorded it
   * (`Game.preferenceChangeLog`), non-display keys included.
   */
  playSettingsLog: readonly PreferenceChangeLogEntry[] | null;
  operationTotals: OperationTotals;
  startingFen: string | null;
  setupPlies: number | null;
};

/**
 * The rank evidence to send with a finished game's result report, or null
 * when there is nothing the server could grade.
 *
 * Only a win can meet a game requirement, so any other result sends nothing.
 * A game without a start-of-game settings snapshot or without the monotonic
 * peek ledger (`operationTotals`, absent on games recorded before it existed)
 * is also left out: the server refuses such evidence anyway, and the report
 * still earns its Exp without it.
 *
 * The change log goes up raw, not through `normalizePlaySettingsLog`. That
 * normalizer drops a change anchored past the game's last half-move, which is
 * what a change becomes when the moves after it are undone; the server pulls
 * such a change back to the end of the game instead, so that a board revealed
 * and then undone still counts against the 1dan bar. Normalizing here would
 * delete it before the server could see it. The server filters the log to its
 * display keys itself.
 */
export function buildRankEvidence(evidence: FinishedGameEvidence): RankEvidenceReport | null {
  if (evidence.result !== 'win') return null;
  const playSettings = normalizePlaySettings(evidence.playSettings);
  if (!playSettings || !evidence.operationTotals) return null;

  return {
    moveCount: evidence.moveCount,
    playSettings,
    playSettingsLog: evidence.changeLog ?? null,
    operationTotals: evidence.operationTotals,
    startingFen: evidence.startingFen ?? null,
    setupPlies: evidence.setupPlies ?? null,
  };
}
