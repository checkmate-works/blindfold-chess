import { describe, expect, it } from "vitest";

import {
  lastPlyOf,
  moveIndexOfPly,
  plyOfMoveIndex,
  reviewPositions,
  reviewTerminationMark,
} from "./review-replay";

// Fool's mate: White is mated after 2...Qh4#.
const FOOLS_MATE = ["f3", "e5", "g4", "Qh4#"];

describe("reviewPositions", () => {
  it("holds the start and one position per move", () => {
    const positions = reviewPositions({ moves: ["e4", "e5"] });
    expect(positions).toHaveLength(3);
    expect(positions[0].lastMove).toBeUndefined();
    expect(positions[1].lastMove).toEqual({ from: "e2", to: "e4" });
    expect(lastPlyOf(positions)).toBe(2);
  });

  it("stops at a move that cannot be played", () => {
    const positions = reviewPositions({ moves: ["e4", "Ke8", "Nf3"] });
    expect(lastPlyOf(positions)).toBe(1);
  });

  it("starts from a custom position", () => {
    const startingFen = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1";
    const positions = reviewPositions({ moves: ["e4"], startingFen });
    expect(positions[0].fen).toBe(startingFen);
    expect(positions[1].lastMove).toEqual({ from: "e2", to: "e4" });
  });
});

describe("ply and move index", () => {
  it("maps the start to no move and back", () => {
    expect(moveIndexOfPly(0)).toBe(-1);
    expect(plyOfMoveIndex(moveIndexOfPly(5))).toBe(5);
  });
});

describe("reviewTerminationMark", () => {
  const positions = reviewPositions({ moves: FOOLS_MATE });

  it("marks the mated king on the final position", () => {
    expect(
      reviewTerminationMark(
        { result: "loss", playerColor: "white", moves: FOOLS_MATE },
        positions,
        4,
      ),
    ).toEqual({ square: "e1", kind: "checkmate" });
  });

  it("marks nothing before the final position", () => {
    expect(
      reviewTerminationMark(
        { result: "loss", playerColor: "white", moves: FOOLS_MATE },
        positions,
        3,
      ),
    ).toBeNull();
  });

  it("reads a loss short of mate as a resignation", () => {
    const moves = ["e4", "e5"];
    expect(
      reviewTerminationMark(
        { result: "win", playerColor: "white", moves },
        reviewPositions({ moves }),
        2,
      ),
    ).toEqual({ square: "e8", kind: "resignation" });
  });

  it("marks nothing for a draw or a game in progress", () => {
    for (const result of ["draw", undefined] as const) {
      expect(
        reviewTerminationMark(
          { result, playerColor: "white", moves: FOOLS_MATE },
          positions,
          4,
        ),
      ).toBeNull();
    }
  });

  it("marks nothing when the moves could not all be replayed", () => {
    const moves = ["e4", "Ke8"];
    const cut = reviewPositions({ moves });
    expect(
      reviewTerminationMark(
        { result: "win", playerColor: "white", moves },
        cut,
        lastPlyOf(cut),
      ),
    ).toBeNull();
  });
});
