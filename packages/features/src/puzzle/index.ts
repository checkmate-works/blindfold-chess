export type { PuzzleSolutionMove } from "./types";
export type {
  AcceptedPuzzleOutcome,
  Attempt,
  MoveSquares,
  ParsedSolution,
  PuzzleSubmitOutcome,
  SessionState,
  SolveContext,
} from "./puzzle-match";
export {
  countCurrentStepMistakes,
  countHintedMoves,
  evaluatePuzzleHint,
  evaluatePuzzleSubmit,
  parseSolutionLines,
} from "./puzzle-match";
export type {
  AttemptCell,
  AttemptRow,
  AttemptStatus,
  PlayerStep,
} from "./attempt-history";
export {
  buildCells,
  buildRows,
  computeAttemptStatus,
  groupAttemptsByPlayerStep,
} from "./attempt-history";
export type { SolutionPair } from "./solution-pairs";
export { buildSolutionPairs } from "./solution-pairs";
export { MAX_SOLUTION_MOVES } from "./limits";
export type { SolutionLineEnd } from "./solution-line-end";
export { solutionLineEnd } from "./solution-line-end";
export type {
  ReviewCandidate,
  ReviewPosition,
  ReviewScore,
  SolutionFinding,
} from "./solution-review";
export { reviewSolution, worthConsidering } from "./solution-review";
