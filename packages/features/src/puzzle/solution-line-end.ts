import { getLegalMoves, isCheckmateFen, validateFen } from "../chess-core";

import { MAX_SOLUTION_MOVES } from "./limits";

/** Whether another move can follow a solution line, and if not, why. */
export type SolutionLineEnd = "open" | "checkmate" | "noMoves" | "full";

/**
 * How a puzzle solution of `moveCount` moves stands at `tipFen`, the position
 * after its last move: it ends in `checkmate`, the side to move has no legal
 * move (`noMoves`, stalemate), it holds as many moves as a solution may
 * (`full`), or another move can follow (`open`). How the game stands is said
 * before the count, being the better news. A `tipFen` that is no position has
 * no ended game, so only the count is asked.
 *
 * The authoring screens of every platform ask here: the one that knew only
 * checkmate and the count went on taking moves after a stalemate, and called
 * each of them illegal.
 */
export function solutionLineEnd(
  tipFen: string,
  moveCount: number,
): SolutionLineEnd {
  if (isCheckmateFen(tipFen)) return "checkmate";
  if (validateFen(tipFen) && getLegalMoves(tipFen).length === 0) {
    return "noMoves";
  }
  return moveCount >= MAX_SOLUTION_MOVES ? "full" : "open";
}
