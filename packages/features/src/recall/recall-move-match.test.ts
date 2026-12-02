import { describe, expect, it } from "vitest";

import { isRecallMoveMatch } from "./recall-move-match";

describe("isRecallMoveMatch", () => {
  it("matches identical moves", () => {
    expect(isRecallMoveMatch("e4", "e4")).toBe(true);
  });

  it("accepts a move typed without the check mark the game records", () => {
    expect(isRecallMoveMatch("Qh5", "Qh5+")).toBe(true);
  });

  it("accepts a move typed without the mate mark", () => {
    expect(isRecallMoveMatch("Qxf7", "Qxf7#")).toBe(true);
  });

  it("accepts a move typed with a mark the game does not record", () => {
    expect(isRecallMoveMatch("Nf3+", "Nf3")).toBe(true);
  });

  it("ignores annotation glyphs on either side", () => {
    expect(isRecallMoveMatch("Bb5!?", "Bb5")).toBe(true);
    expect(isRecallMoveMatch("Bb5", "Bb5??")).toBe(true);
  });

  it("rejects a different move", () => {
    expect(isRecallMoveMatch("Qh4", "Qh5+")).toBe(false);
  });

  it("does not ignore marks in the middle of the move", () => {
    expect(isRecallMoveMatch("Q+h5", "Qh5")).toBe(false);
  });

  it("is case-sensitive, since a piece letter changes the move", () => {
    expect(isRecallMoveMatch("B4", "b4")).toBe(false);
  });
});
