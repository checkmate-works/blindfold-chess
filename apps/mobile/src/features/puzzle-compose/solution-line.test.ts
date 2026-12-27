import { STARTING_FEN } from "@blindfold-chess/features/chess-core/fen";
import { MAX_SOLUTION_MOVES } from "@blindfold-chess/features/puzzle";
import { describe, expect, it } from "vitest";

import {
  appendSolutionMove,
  isSolutionPlayable,
  playableLine,
  solutionEnd,
  solutionTipFen,
} from "./solution-line";

const line = (...sans: string[]) => sans.map((san) => ({ san, note: "" }));

/** Knights going out and back: legal for as long as wanted. */
const shuffle = (length: number) =>
  line(
    ...Array.from(
      { length },
      (_, i) => ["Nf3", "Nf6", "Ng1", "Ng8"][i % 4] as string,
    ),
  );

const MATE_IN_ONE = "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1";
const STALEMATE_IN_ONE = "7k/8/8/6Q1/8/8/8/K7 w - - 0 1";

describe("solutionTipFen", () => {
  it("is the position itself for an empty line", () => {
    expect(solutionTipFen(STARTING_FEN, [])).toBe(STARTING_FEN);
  });

  it("is the position after the last move", () => {
    expect(solutionTipFen(STARTING_FEN, line("e4", "e5"))).toMatch(
      /^rnbqkbnr\/pppp1ppp\/8\/4p3\/4P3\/8\/PPPP1PPP\/RNBQKBNR w /,
    );
  });

  it("is null when the line or the position cannot be played", () => {
    expect(solutionTipFen(STARTING_FEN, line("e4", "e4"))).toBeNull();
    expect(solutionTipFen("", [])).toBeNull();
    expect(solutionTipFen("not a fen", line("e4"))).toBeNull();
  });
});

describe("playableLine", () => {
  it("is the position after the last move, with that move", () => {
    const played = playableLine(STARTING_FEN, line("e4", "e5"));
    expect(played.fen).toBe(solutionTipFen(STARTING_FEN, line("e4", "e5")));
    expect(played.lastMove).toEqual({ from: "e7", to: "e5" });
  });

  it("stops before a move that cannot be played", () => {
    expect(playableLine(STARTING_FEN, line("e4", "e4", "Nf6"))).toEqual(
      playableLine(STARTING_FEN, line("e4")),
    );
  });

  it("is the FEN itself with no last move when nothing can be played", () => {
    for (const [fen, solution] of [
      [STARTING_FEN, []],
      [STARTING_FEN, line("Ke2")],
      ["", line("e4")],
      ["not a fen", line("e4")],
    ] as const) {
      expect(playableLine(fen, solution)).toEqual({ fen, lastMove: null });
    }
  });
});

describe("isSolutionPlayable", () => {
  it("keeps a line that is still legal after the position changed", () => {
    const withoutQueens =
      "rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1";
    expect(isSolutionPlayable(withoutQueens, line("e4", "e5"))).toBe(true);
  });

  it("gives up a line one of whose moves is no longer legal", () => {
    const withoutQueens =
      "rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1";
    expect(isSolutionPlayable(withoutQueens, line("e4", "e5", "Qh5"))).toBe(
      false,
    );
  });
});

describe("appendSolutionMove", () => {
  it("adds the move in chess.js's spelling and keeps the notes before it", () => {
    const start = [{ san: "e4", note: "Best by test" }];
    expect(appendSolutionMove(STARTING_FEN, start, "e5")).toEqual([
      ...start,
      { san: "e5", note: "" },
    ]);
    expect(appendSolutionMove(MATE_IN_ONE, [], "Ra8")).toEqual(line("Ra8#"));
  });

  it("refuses an illegal move and one after an unplayable line", () => {
    expect(appendSolutionMove(STARTING_FEN, [], "Ke2")).toBeNull();
    expect(appendSolutionMove(STARTING_FEN, line("Ke2"), "e5")).toBeNull();
  });

  it("refuses a move past the longest solution", () => {
    const almost = shuffle(MAX_SOLUTION_MOVES - 1);
    const full = appendSolutionMove(STARTING_FEN, almost, "Ng8");
    expect(full).toHaveLength(MAX_SOLUTION_MOVES);
    expect(appendSolutionMove(STARTING_FEN, full ?? [], "Nf3")).toBeNull();
  });
});

describe("solutionEnd", () => {
  it("is open while another move can follow", () => {
    expect(solutionEnd(STARTING_FEN, line("e4"))).toBe("open");
  });

  it("ends at checkmate, at stalemate and at the longest solution", () => {
    expect(solutionEnd(MATE_IN_ONE, line("Ra8#"))).toBe("checkmate");
    expect(solutionEnd(STALEMATE_IN_ONE, line("Qg6"))).toBe("noMoves");
    expect(solutionEnd(STARTING_FEN, shuffle(MAX_SOLUTION_MOVES))).toBe("full");
  });

  it("does not call an unplayable line ended", () => {
    expect(solutionEnd(STARTING_FEN, line("Ke2"))).toBe("open");
  });
});
