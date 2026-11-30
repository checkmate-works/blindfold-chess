import { describe, expect, it } from "vitest";

import { findDisambiguations } from "../moves";
import { getStartingFen } from "../fen";

// Knights on b1 and f3 can both reach d2. White to move.
const TWO_KNIGHTS = "4k3/8/8/8/8/5N2/8/RN3RK1 w - - 0 1";
// Rooks on d1 and d8 both reach d4 along the file: rank disambiguation.
const STACKED_ROOKS = "3R4/7k/8/8/8/8/8/3R2K1 w - - 0 1";
// Rooks on a1 and f1 both reach d1, where a black knight stands, and the
// rook landing there checks the king on d8.
const ROOKS_ONTO_KNIGHT = "3k4/8/8/8/8/8/8/R2n1RK1 w - - 0 1";

describe("findDisambiguations", () => {
  it("lists both knights' moves when two knights reach the square", () => {
    expect(findDisambiguations(TWO_KNIGHTS, "Nd2").sort()).toEqual([
      "Nbd2",
      "Nfd2",
    ]);
  });

  it("lists rank-disambiguated moves for rooks on one file", () => {
    expect(findDisambiguations(STACKED_ROOKS, "Rd4").sort()).toEqual([
      "R1d4",
      "R8d4",
    ]);
  });

  it("accepts a capture mark and a check suffix", () => {
    expect(findDisambiguations(ROOKS_ONTO_KNIGHT, "Rxd1+")).toHaveLength(2);
    expect(findDisambiguations(ROOKS_ONTO_KNIGHT, "Rd1")).toHaveLength(2);
  });

  it("is empty when only one piece of that kind reaches the square", () => {
    expect(findDisambiguations(TWO_KNIGHTS, "Nh4")).toEqual([]);
    expect(findDisambiguations(getStartingFen(), "Nf3")).toEqual([]);
  });

  it("is empty when the input already names the origin", () => {
    expect(findDisambiguations(TWO_KNIGHTS, "Nbd2")).toEqual([]);
  });

  it("is empty for pawn moves, castling and junk", () => {
    expect(findDisambiguations(getStartingFen(), "e4")).toEqual([]);
    expect(findDisambiguations(getStartingFen(), "O-O")).toEqual([]);
    expect(findDisambiguations(getStartingFen(), "")).toEqual([]);
  });

  it("is empty rather than throwing on an invalid FEN", () => {
    expect(findDisambiguations("not a fen", "Nd2")).toEqual([]);
  });
});
