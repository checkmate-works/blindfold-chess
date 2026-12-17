import { describe, expect, it } from "vitest";

import { spokenMoveText } from "../speak";

describe("spokenMoveText", () => {
  it("names the piece and the square, in English", () => {
    expect(spokenMoveText("Nf3")).toBe("knight f3");
  });

  it("reads a pawn move as its square alone", () => {
    expect(spokenMoveText("e4")).toBe("e4");
  });

  it("says the capture, with the file a pawn captures from", () => {
    expect(spokenMoveText("Bxc4")).toBe("bishop takes c4");
    expect(spokenMoveText("exd5")).toBe("e takes d5");
  });

  it("keeps the square or file that tells two pieces apart", () => {
    expect(spokenMoveText("Nbd2")).toBe("knight b d2");
    expect(spokenMoveText("R1xe2")).toBe("rook 1 takes e2");
  });

  it("ends with check or checkmate", () => {
    expect(spokenMoveText("Qh5+")).toBe("queen h5, check");
    expect(spokenMoveText("Qxf7#")).toBe("queen takes f7, checkmate");
  });

  it("names castling by its side", () => {
    expect(spokenMoveText("O-O")).toBe("castles kingside");
    expect(spokenMoveText("O-O-O+")).toBe("castles queenside, check");
  });

  it("names the piece a pawn promotes to", () => {
    expect(spokenMoveText("e8=Q")).toBe("e8 promotes to queen");
    expect(spokenMoveText("bxa1=N+")).toBe(
      "b takes a1 promotes to knight, check",
    );
  });

  it("returns what is not a move as it is", () => {
    expect(spokenMoveText("resigns")).toBe("resigns");
  });
});
