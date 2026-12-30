// Pure barrel — the saved-game record shared by web and mobile: its types,
// the guards that validate an untrusted copy of it, and the pure derivations
// over it. Storage (localStorage, AsyncStorage, the DB) stays in the apps.
export type {
  Game,
  GamePlaySettings,
  GameSortOption,
  MoveOperationLog,
  OperationTotals,
  PlaySettingsChangeEntry,
  PreferenceChangeLogEntry,
  SortDirection,
  StoredGame,
  UndoneMoveLog,
} from "./types";
export type { MoveInputMethod } from "./move-operation-log";
export { MOVE_INPUT_METHODS, isMoveOperationLog } from "./move-operation-log";
export type { GameStats, MoveMarker } from "./compute-game-stats";
export {
  MOVE_MARKERS,
  computeGameStats,
  markerForLog,
} from "./compute-game-stats";
export type { CastlingSide } from "./castling-notation";
export { castlingSideOf } from "./castling-notation";
export type { IllegalAttemptSquares } from "./illegal-attempts";
export {
  parseAttemptSquares,
  resolveIllegalAttemptSquares,
} from "./illegal-attempts";
export {
  EMPTY_OPERATION_TOTALS,
  isOperationTotals,
  readOperationTotals,
  sumOperationLogs,
} from "./operation-totals";
export {
  MAX_INVALID_ATTEMPTS,
  MAX_UNDONE_LOGS,
  isUndoneMoveLog,
} from "./undone-logs";
export {
  foldPlaySettingsToDisplay,
  playSettingsToThumbnailDisplay,
} from "./as-played-display";
export type { BlindfoldDisplayAxes } from "./play-settings-log";
export {
  foldBoardVisibility,
  gameUsedNotablePlaySettings,
  normalizePlaySettings,
  normalizePlaySettingsLog,
  playSettingsAreNotable,
  playSettingsAtHalfMove,
  playSettingsOf,
  resolvePlaySettingsChanges,
} from "./play-settings-log";
export {
  isConstrainedPlaySettings,
  maintainedHiddenBoard,
} from "./play-settings-constraint";
export { playedMoveCount, playedPlies } from "./played-moves";
export { startedFromStandardPosition } from "./standard-start";
export type { OperationCount } from "./move-ops-alignment";
export {
  getPlayerMoveIndices,
  hasOps,
  logForMovesIndex,
  operationCounts,
} from "./move-ops-alignment";
export type { RevealableAxes } from "./reveal-pieces";
export { hidesAnyPiece, revealPieces } from "./reveal-pieces";
export type { HiddenBoardWinEvidence } from "./hidden-board-win";
export { qualifiesAsHiddenBoardWin } from "./hidden-board-win";
export { winnerSide } from "./winner-side";
