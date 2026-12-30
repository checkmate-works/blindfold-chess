import type { usePuzzleSolutionMoves } from '../_hooks/use-puzzle-solution-moves';

type SolutionMoves = ReturnType<typeof usePuzzleSolutionMoves>;

/** The control a position-step error belongs to. */
export type PuzzlePositionField = 'fen';

/** Translation keys under `practice.puzzle.create`. */
export type PuzzlePositionErrorKey = 'positionInvalid';

export type PuzzlePositionError = { field: PuzzlePositionField; key: PuzzlePositionErrorKey };

/**
 * Pre-submit validation for the position step (create and edit). Returns
 * the first failing rule as a `{ field, key }` pair so the caller can put
 * the message on the control at fault and focus it, or null when the step
 * may be left.
 */
export function validatePuzzlePosition(input: {
  trimmedFen: string;
  isFenValid: boolean;
}): PuzzlePositionError | null {
  if (input.trimmedFen === '' || !input.isFenValid) {
    return { field: 'fen', key: 'positionInvalid' };
  }
  return null;
}

/**
 * Pre-submit validation for the solution step (create and edit). Clears the
 * previous field error, then re-checks the one hard requirement (at least
 * one solution move). On failure it flags `solution.solutionError` and
 * returns `false`; the caller aborts.
 */
export function validatePuzzleSolution(
  solution: SolutionMoves,
  solutionRequiredMessage: string
): boolean {
  solution.setSolutionError(null);

  if (solution.moves.length === 0) {
    solution.setSolutionError(solutionRequiredMessage);
    return false;
  }

  return true;
}
