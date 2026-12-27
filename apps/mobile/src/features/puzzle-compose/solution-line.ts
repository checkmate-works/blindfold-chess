import {
  executeMove,
  getLegalMoves,
  isCheckmateFen,
  replayMoves,
  validateFen,
} from "@blindfold-chess/features/chess-core";
import type { PositionDraftSolutionMove } from "@blindfold-chess/features/position-draft";
import { MAX_SOLUTION_MOVES } from "@blindfold-chess/features/puzzle";

/**
 * The starting position and the one after each move that can be played, up to
 * the first illegal one; `null` for a FEN that is no position.
 */
function positionsOf(
  fen: string,
  solution: readonly PositionDraftSolutionMove[],
) {
  if (!validateFen(fen)) return null;
  return replayMoves(
    solution.map(({ san }) => san),
    fen,
  );
}

/**
 * The position after as many moves of the solution as can be played, and the
 * last of them; `fen` as it is when none can.
 */
export function playableLine(
  fen: string,
  solution: readonly PositionDraftSolutionMove[],
): { fen: string; lastMove: { from: string; to: string } | null } {
  const tip = positionsOf(fen, solution)?.at(-1);
  return tip?.lastMove
    ? { fen: tip.fen, lastMove: tip.lastMove }
    : { fen, lastMove: null };
}

/**
 * The position after the whole solution, or `null` when it cannot be played
 * from `fen` (an illegal move, or a FEN that is no position). A draft may
 * hold such a line: only publishing demands a legal one.
 */
export function solutionTipFen(
  fen: string,
  solution: readonly PositionDraftSolutionMove[],
): string | null {
  const positions = positionsOf(fen, solution);
  if (positions === null || positions.length <= solution.length) return null;
  return solution.length === 0 ? fen : positions[solution.length].fen;
}

/**
 * Whether every move of the solution is legal from `fen`. The position step
 * asks this after the position changed: a line that is still legal is kept
 * without a word, and only one that is not is cleared, after asking, since
 * the notes on its moves cannot be brought back.
 */
export function isSolutionPlayable(
  fen: string,
  solution: readonly PositionDraftSolutionMove[],
): boolean {
  return solutionTipFen(fen, solution) !== null;
}

/**
 * The solution with `san` played after it, spelled as chess.js writes it and
 * with an empty note; `null` when the move is illegal there or the line
 * already has `MAX_SOLUTION_MOVES` moves.
 */
export function appendSolutionMove(
  fen: string,
  solution: readonly PositionDraftSolutionMove[],
  san: string,
): PositionDraftSolutionMove[] | null {
  if (solution.length >= MAX_SOLUTION_MOVES) return null;
  const tip = solutionTipFen(fen, solution);
  const played = tip === null ? null : executeMove(tip, san);
  if (played === null) return null;
  return [...solution, { san: played.moveResult.san, note: "" }];
}

/**
 * Whether another move can follow the solution, and if not, why: it ends in
 * `checkmate`, the side to move has no legal move (`noMoves`, stalemate), or
 * it holds as many moves as a solution may (`full`). How the game stands is
 * said before the count, being the better news. A line that cannot be played
 * has not reached an end, so it is `open`; ask {@link isSolutionPlayable}.
 */
export function solutionEnd(
  fen: string,
  solution: readonly PositionDraftSolutionMove[],
): "open" | "checkmate" | "noMoves" | "full" {
  const tip = solutionTipFen(fen, solution);
  if (tip === null) return "open";
  if (isCheckmateFen(tip)) return "checkmate";
  if (getLegalMoves(tip).length === 0) return "noMoves";
  return solution.length >= MAX_SOLUTION_MOVES ? "full" : "open";
}
