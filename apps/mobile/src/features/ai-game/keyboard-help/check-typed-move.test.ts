import { describe, expect, it } from "vitest";

import {
  PIECE_CAPTURE,
  PROMOTION,
  START,
  THREE_KNIGHTS,
  TWO_KNIGHTS,
  TWO_ROOKS,
} from "../../voice-input/help-examples";
import { checkTypedMove } from "./check-typed-move";

const BACK_RANK_MATE = "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1";

describe("checkTypedMove", () => {
  it.each([
    { name: "× left out", fen: PIECE_CAPTURE, san: "Nxd4", input: "Nd4" },
    { name: "= left out", fen: PROMOTION, san: "e8=Q+", input: "e8Q" },
    { name: "+ typed", fen: PROMOTION, san: "e8=Q+", input: "e8=Q+" },
    {
      name: "a needless origin",
      fen: TWO_KNIGHTS,
      san: "Nbd2",
      input: "Nb1d2",
    },
    { name: "# typed", fen: BACK_RANK_MATE, san: "Re8#", input: "Re8#" },
  ])(
    "accepts $input for $san, as the game plays it ($name)",
    ({ fen, san, input }) => {
      expect(checkTypedMove({ fen, san }, input)).toEqual({ kind: "matched" });
    },
  );

  it("names the move played when the input is a different legal move", () => {
    expect(checkTypedMove({ fen: TWO_KNIGHTS, san: "Nbd2" }, "Nfd2")).toEqual({
      kind: "otherMove",
      san: "Nfd2",
    });
  });

  it.each([
    { fen: TWO_KNIGHTS, san: "Nbd2", input: "Nd2" },
    { fen: TWO_ROOKS, san: "R1a3", input: "Ra3" },
    { fen: THREE_KNIGHTS, san: "Nd2e4", input: "Ne4" },
  ])(
    "lists the candidates the game's hint would when $input needs its origin",
    ({ fen, san, input }) => {
      const result = checkTypedMove({ fen, san }, input);
      expect(result.kind).toBe("ambiguous");
      if (result.kind !== "ambiguous") return;
      expect(result.candidates.length).toBeGreaterThanOrEqual(2);
      expect(result.candidates).toContain(san);
    },
  );

  it.each([
    { name: "a lowercase piece", fen: START, san: "Nf3", input: "nf3" },
    {
      name: "a promotion without its piece",
      fen: PROMOTION,
      san: "e8=Q+",
      input: "e8",
    },
    { name: "an illegal move", fen: START, san: "Nf3", input: "Ke5" },
  ])(
    "refuses $input, which the game refuses ($name)",
    ({ fen, san, input }) => {
      expect(checkTypedMove({ fen, san }, input)).toEqual({ kind: "notAMove" });
    },
  );
});
