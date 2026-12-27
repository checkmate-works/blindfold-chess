import { describe, expect, it } from "vitest";

import { STARTING_FEN } from "../chess-core/fen";
import { MAX_SOLUTION_MOVES } from "./limits";
import { solutionLineEnd } from "./solution-line-end";

const CHECKMATE = "R5k1/5ppp/8/8/8/8/8/6K1 b - - 1 1";
const STALEMATE = "7k/8/6Q1/8/8/8/8/K7 b - - 1 1";

describe("solutionLineEnd", () => {
  it("is open while a move can follow", () => {
    expect(solutionLineEnd(STARTING_FEN, 0)).toBe("open");
    expect(solutionLineEnd(STARTING_FEN, MAX_SOLUTION_MOVES - 1)).toBe("open");
  });

  it("tells checkmate from stalemate", () => {
    expect(solutionLineEnd(CHECKMATE, 1)).toBe("checkmate");
    expect(solutionLineEnd(STALEMATE, 1)).toBe("noMoves");
  });

  it("is full at the longest solution, unless the game ended there", () => {
    expect(solutionLineEnd(STARTING_FEN, MAX_SOLUTION_MOVES)).toBe("full");
    expect(solutionLineEnd(CHECKMATE, MAX_SOLUTION_MOVES)).toBe("checkmate");
    expect(solutionLineEnd(STALEMATE, MAX_SOLUTION_MOVES)).toBe("noMoves");
  });

  it("asks only the count for a FEN that is no position", () => {
    expect(solutionLineEnd("", 0)).toBe("open");
    expect(solutionLineEnd("nonsense", MAX_SOLUTION_MOVES)).toBe("full");
  });
});
