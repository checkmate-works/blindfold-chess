// Pure barrel — blindfold board display rules and interactive-board input
// policy. No React, no DOM, no chess.js.
export type {
  BlindfoldDisplaySettings,
  DisplayablePiece,
  HiddenPieceStyle,
  MoveSquares,
  PawnHideMode,
  PieceColor,
  PieceColorMode,
  PieceDisplay,
  PieceShapeMode,
} from "./types";
export {
  areDestinationsObscured,
  isBoardObfuscated,
  isShownAsCircle,
  resolvePieceDisplay,
  shownPieceColor,
} from "./piece-display";
export type { BoardClickAction } from "./click-policy";
export { classifyBoardClick, classifyMoveAttempt } from "./click-policy";
export { describeIllegalAttempt } from "./describe-illegal-attempt";
export type { SquareHighlightType } from "./highlight";
export { resolveSquareHighlight } from "./highlight";
export { squareToBoardIndices } from "./coords";
export type { TerminationMark, TerminationMarkKind } from "./termination-mark";
export {
  HASH_GLYPH_PATHS,
  TERMINATION_MARK_STYLE,
  isFinalPosition,
  resolveLosingColor,
  resolveTerminationMark,
} from "./termination-mark";
