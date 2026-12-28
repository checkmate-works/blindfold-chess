import { isBlackToMoveFromFen } from "../chess-core";

/**
 * An engine's verdict on a position or a move, from white's perspective:
 * centipawns, and mate in N moves (positive = white wins) when it sees one.
 */
export type ReviewScore = { score: number; mate?: number };

/** A candidate move in a position, best first in its list. */
export type ReviewCandidate = ReviewScore & { san: string };

/** One position of a solution line. */
export type ReviewPosition = {
  fen: string;
  /**
   * The engine's candidates, or how the game ended when there is no move to
   * search for.
   */
  outcome: ReviewCandidate[] | "checkmate" | "draw";
};

/**
 * Something for the author to look at again in a solution.
 *
 * - `betterMove`: the solver's move gives away much of what `san` keeps.
 * - `alsoWorks`: `san` is as good as the solver's move, but only the entered
 *   one is accepted as correct.
 * - `strongerReply`: the opponent has a clearly better answer in `san`, so
 *   the line depends on a mistake.
 */
export type SolutionFinding = {
  kind: "betterMove" | "alsoWorks" | "strongerReply";
  /** 0-based index of the solution move it is about. */
  moveIndex: number;
  san: string;
};

/**
 * How much of the expected result (0 = loss, 1 = win) a move may give away.
 * Winning chances rather than centipawns, because 300 centipawns decide a
 * level game and change nothing in one that is already won.
 */
const CLEARLY_WORSE = 0.1;
const AS_GOOD = 0.05;

/** The slope Lichess fitted to its games to turn centipawns into results. */
const CENTIPAWN_SLOPE = 0.00368208;

type MoverScore = { expected: number; mate?: number };

function forMover(value: ReviewScore, blackToMove: boolean): MoverScore {
  const sign = blackToMove ? -1 : 1;
  if (value.mate !== undefined) {
    const mate = value.mate * sign;
    return { expected: mate > 0 ? 1 : 0, mate };
  }
  return {
    expected: 1 / (1 + Math.exp(-CENTIPAWN_SLOPE * value.score * sign)),
  };
}

/**
 * How much better `a` is than `b`, in expected result. Two mates for the same
 * side are told apart by length alone: the quicker win or the longer defence
 * counts as clearly better.
 */
function advantage(a: MoverScore, b: MoverScore): number {
  if (
    a.mate !== undefined &&
    b.mate !== undefined &&
    a.mate > 0 === b.mate > 0
  ) {
    // 2 beats 4 when mating; -4 beats -2 when being mated.
    return Math.sign(b.mate - a.mate);
  }
  // Winning material is no substitute for a mate the puzzle is about.
  if (a.mate !== undefined && a.mate > 0) return 1;
  if (b.mate !== undefined && b.mate > 0) return -1;
  return a.expected - b.expected;
}

/**
 * The candidates that are not clearly worse than the best one, which is
 * included. `candidates` are best first, `fen` the position they are for.
 */
export function worthConsidering<T extends ReviewScore>(
  fen: string,
  candidates: T[],
): T[] {
  const blackToMove = isBlackToMoveFromFen(fen);
  const best = candidates[0];
  if (!best) return [];
  return candidates.filter(
    (candidate) =>
      advantage(
        forMover(best, blackToMove),
        forMover(candidate, blackToMove),
      ) <= CLEARLY_WORSE,
  );
}

/**
 * The played move's own score: its candidate line when the engine listed it,
 * otherwise what the position after it is worth. The candidates come from one
 * search and compare best with each other.
 */
function scorePlayed(
  san: string,
  candidates: ReviewCandidate[],
  next: ReviewPosition,
  blackToMove: boolean,
): MoverScore | null {
  const listed = candidates.find((candidate) => candidate.san === san);
  if (listed) return forMover(listed, blackToMove);
  if (next.outcome === "checkmate") return { expected: 1, mate: 1 };
  if (next.outcome === "draw") return { expected: 0.5 };

  const best = next.outcome[0];
  if (!best) return null;
  const score = forMover(best, blackToMove);
  // A mate counted after the move is one move longer counted from before it.
  return score.mate !== undefined && score.mate > 0
    ? { ...score, mate: score.mate + 1 }
    : score;
}

/**
 * Compare a puzzle's solution with an engine's candidates, for its author.
 *
 * `positions` are the line's positions in order, one more than `moves`. The
 * solver plays the even moves. At most one finding per move: a move that is
 * not the best has no use for a list of equals.
 *
 * Findings are advice. A browser's search is short, and an author may well
 * want the reply that shows the idea rather than the most stubborn one, so
 * nothing may refuse a puzzle on them.
 */
export function reviewSolution(
  moves: string[],
  positions: ReviewPosition[],
): SolutionFinding[] {
  return moves.flatMap((san, moveIndex): SolutionFinding[] => {
    const position = positions[moveIndex];
    const next = positions[moveIndex + 1];
    if (!position || !next || typeof position.outcome === "string") return [];

    const candidates = position.outcome;
    const best = candidates[0];
    const blackToMove = isBlackToMoveFromFen(position.fen);
    const played = scorePlayed(san, candidates, next, blackToMove);
    if (!best || !played) return [];

    const solverMoves = moveIndex % 2 === 0;
    if (
      best.san !== san &&
      advantage(forMover(best, blackToMove), played) > CLEARLY_WORSE
    ) {
      const kind = solverMoves ? "betterMove" : "strongerReply";
      return [{ kind, moveIndex, san: best.san }];
    }
    if (!solverMoves) return [];

    const equal = candidates.find(
      (candidate) =>
        candidate.san !== san &&
        advantage(played, forMover(candidate, blackToMove)) <= AS_GOOD,
    );
    return equal ? [{ kind: "alsoWorks", moveIndex, san: equal.san }] : [];
  });
}
