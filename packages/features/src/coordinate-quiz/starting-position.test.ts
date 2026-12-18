import { describe, expect, it } from "vitest";

import { STARTING_POSITION_PIECES } from "./starting-position";

describe("STARTING_POSITION_PIECES", () => {
  it("holds the 32 pieces of ranks 1, 2, 7 and 8", () => {
    const squares = Object.keys(STARTING_POSITION_PIECES);

    expect(squares).toHaveLength(32);
    expect(squares.every((square) => /^[a-h][1278]$/.test(square))).toBe(true);
  });

  it("puts each side's king and queen on their own files", () => {
    expect(STARTING_POSITION_PIECES.e1).toEqual({ type: "k", color: "w" });
    expect(STARTING_POSITION_PIECES.d1).toEqual({ type: "q", color: "w" });
    expect(STARTING_POSITION_PIECES.e8).toEqual({ type: "k", color: "b" });
    expect(STARTING_POSITION_PIECES.d8).toEqual({ type: "q", color: "b" });
  });

  it("lines the pawns up on ranks 2 and 7 and the rooks in the corners", () => {
    expect(STARTING_POSITION_PIECES.a2).toEqual({ type: "p", color: "w" });
    expect(STARTING_POSITION_PIECES.h7).toEqual({ type: "p", color: "b" });
    expect(STARTING_POSITION_PIECES.a1).toEqual({ type: "r", color: "w" });
    expect(STARTING_POSITION_PIECES.h8).toEqual({ type: "r", color: "b" });
  });

  it("leaves the middle of the board empty", () => {
    expect(STARTING_POSITION_PIECES.e4).toBeUndefined();
  });
});
