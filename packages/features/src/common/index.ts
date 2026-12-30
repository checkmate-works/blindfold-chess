export {
  FILES,
  RANKS,
  DISPLAY_RANKS,
  BOARD_SIZE,
  TOTAL_SQUARES,
  BOARD_LAST_INDEX,
} from "./constants";
export type {
  BasePracticeResult,
  BasePracticeSettings,
  PracticeResultWithMistakes,
  PracticeMode,
} from "./types";
export { DEFAULT_BASE_PRACTICE_SETTINGS } from "./types";
export {
  type CountdownState,
  COUNTDOWN_STEP_DURATION,
  COUNTDOWN_START_DISPLAY_DURATION,
  COUNTDOWN_INITIAL_VALUE,
  getNextCountdownValue,
  isCountdownActive,
} from "./countdown";
export {
  calculateAnswerAccuracy,
  computePracticeResult,
  deriveResultStats,
  type StatItem,
  type ResultStat,
  type ResultStatKey,
  type DerivedResultStats,
  type DeriveResultStatsLabels,
} from "./practice-result";
export {
  ALL_SQUARES,
  computeSquareColor,
  fileRankToSquare,
  formatTime,
  generateRandomSquare,
  generateSquareSequence,
  isLightSquare,
  isNonNegativeInteger,
  isOneOf,
  isPlainObject,
  isSide,
  isSquare,
  isStringArray,
  isValidSquare,
  type RandomSource,
  resolveOrientation,
  shuffleArray,
  squareToFileIndex,
  squareToRankIndex,
  utf8ByteLength,
} from "./utils";
export type { DisplayPieceType } from "./piece-glyphs";
export {
  KNIGHT_OFFSETS,
  BISHOP_DIRS,
  ROOK_DIRS,
  QUEEN_DIRS,
  KING_OFFSETS,
} from "./piece-moves";
export type { MirrorAxis } from "./geometry";
export {
  boardAxes,
  mirrorSquare,
  flipForOrientation,
  flipIndex,
} from "./geometry";
export type { MobilityPiece } from "./piece-mobility";
export { getMovesForPiece } from "./piece-mobility";
export type {
  CoordinateBackspaceResult,
  StagedCoordinateSelection,
} from "./coordinate-backspace";
export { applyCoordinateBackspace } from "./coordinate-backspace";
export type {
  PositionAccuracy,
  ScoreDetail,
  SquareDiff,
  SquareStatus,
} from "./accuracy";
export { calculateAccuracy, calculateSquareDifferences } from "./accuracy";
export { FEEDBACK_FLASH_MS, flashFeedbackDuration } from "./flash-policy";
export { toggleSelection } from "./toggle-selection";
export type { PersistentStorage } from "./persistent-storage";
export { parseEncodedJson } from "./encoded-json";
export type { FieldGuard } from "./pick-valid-fields";
export {
  integerBetween,
  isBoolean,
  isFiniteNumber,
  isString,
  oneOf,
  pickValidFields,
} from "./pick-valid-fields";
export type {
  UsePersistentSettingsOptions,
  UsePersistentSettingsReturn,
} from "./use-persistent-settings";
export {
  REPLAY_INITIAL_DELAY_MS,
  REPLAY_MOVE_INTERVAL_MS,
} from "./replay-pace";
export { foldForSearch } from "./fold-for-search";
