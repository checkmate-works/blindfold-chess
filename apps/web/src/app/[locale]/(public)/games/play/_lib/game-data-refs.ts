import type { AlgebraicNotation, Side } from '@blindfold-chess/types';

import type { EngineConfig } from '@/lib/engines';
import type {
  GameOutcome,
  MoveOperationLog,
  OperationTotals,
  PreferenceChangeLogEntry,
  UndoneMoveLog,
} from '@/lib/games/saved-game-types';

import type { PerGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';

/**
 * Refs that track the latest game data values for use in async callbacks.
 */
export type GameDataRefs = {
  moves: React.RefObject<AlgebraicNotation[]>;
  status: React.RefObject<GameOutcome>;
  playerColor: React.RefObject<Side>;
  engineConfig: React.RefObject<EngineConfig>;
  startingFen: React.RefObject<string | undefined>;
  setupPlies: React.RefObject<number | undefined>;
  /**
   * Initial per-game preferences snapshot. Immutable for the life of the
   * game once captured at game start — see {@link Game.gamePreferences}.
   * Mid-game edits do NOT mutate this ref; they accumulate in
   * `preferenceChangeLog` and are folded on top at render time.
   */
  gamePreferences: React.RefObject<PerGamePreferences | undefined>;
  preferenceChangeLog: React.RefObject<PreferenceChangeLogEntry[] | undefined>;
  operationLogs: React.RefObject<MoveOperationLog[] | undefined>;
  operationTotals: React.RefObject<OperationTotals | undefined>;
  undoneLogs: React.RefObject<UndoneMoveLog[] | undefined>;
};

/** The game as it stands now, in the shape the repository stores. */
export function snapshotGameData(refs: GameDataRefs) {
  return {
    moves: refs.moves.current,
    playerColor: refs.playerColor.current,
    engineConfig: refs.engineConfig.current,
    status: refs.status.current,
    startingFen: refs.startingFen.current,
    setupPlies: refs.setupPlies.current,
    gamePreferences: refs.gamePreferences.current,
    preferenceChangeLog: refs.preferenceChangeLog.current,
    operationLogs: refs.operationLogs.current,
    operationTotals: refs.operationTotals.current,
    undoneLogs: refs.undoneLogs.current,
  };
}
