import { describe, expect, it } from "vitest";

import { analyzablePosition } from "../analyzable-position";

describe("analyzablePosition", () => {
  it("accepts a legal position and returns it with clocks reset", () => {
    expect(analyzablePosition("4k3/8/8/8/8/8/4P3/4K3 w - - 12 40")).toEqual({
      ok: true,
      fen: "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1",
    });
  });

  it("drops castling rights the rebuilt placement no longer supports", () => {
    // The original's KQ came along, but the h1 rook was rebuilt on g1.
    expect(analyzablePosition("4k3/8/8/8/8/8/8/R3K1R1 w KQ - 0 1")).toEqual({
      ok: true,
      fen: "4k3/8/8/8/8/8/8/R3K1R1 w Q - 0 1",
    });
  });

  it("drops an en-passant target the rebuilt pawns no longer support", () => {
    expect(analyzablePosition("4k3/8/8/8/8/8/8/4K3 w - d6 0 1")).toEqual({
      ok: true,
      fen: "4k3/8/8/8/8/8/8/4K3 w - - 0 1",
    });
  });

  it("keeps the side to move", () => {
    const result = analyzablePosition("4k3/8/8/8/8/8/8/4K3 b - - 0 1");
    expect(result.ok && result.fen).toBe("4k3/8/8/8/8/8/8/4K3 b - - 0 1");
  });

  it("rejects a board without both kings", () => {
    expect(analyzablePosition("8/8/8/8/8/8/4P3/4K3 w - - 0 1")).toEqual({
      ok: false,
      reason: "kings",
    });
    expect(analyzablePosition("8/8/8/8/8/8/8/8 w - - 0 1")).toEqual({
      ok: false,
      reason: "kings",
    });
  });

  it("rejects a pawn on the back rank", () => {
    expect(analyzablePosition("4k3/8/8/8/8/8/8/P3K3 w - - 0 1")).toEqual({
      ok: false,
      reason: "pawn_placement",
    });
  });

  it("rejects too many pieces on one side", () => {
    expect(
      analyzablePosition("4k3/8/8/8/PPPPPPPP/8/PPPPPPPP/4K3 w - - 0 1"),
    ).toEqual({ ok: false, reason: "piece_count" });
  });

  it("rejects a position where the side not to move is in check", () => {
    // White to move, and the e1 rook already attacks the black king on e8.
    expect(analyzablePosition("4k3/8/8/8/8/8/8/K3R3 w - - 0 1")).toEqual({
      ok: false,
      reason: "opponent_in_check",
    });
  });

  it("accepts the side to move being in check", () => {
    expect(analyzablePosition("4k3/8/8/8/8/8/8/K3R3 b - - 0 1").ok).toBe(true);
  });

  it("rejects an empty string", () => {
    expect(analyzablePosition("")).toEqual({
      ok: false,
      reason: "illegal_position",
    });
  });
});
