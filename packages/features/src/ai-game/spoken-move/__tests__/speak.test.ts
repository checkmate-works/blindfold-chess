import { describe, expect, it } from "vitest";

import { spokenMoveText } from "../speak";

describe("spokenMoveText", () => {
  it("names the piece and the square", () => {
    expect(spokenMoveText("Nf3", "en")).toBe("knight f3");
    expect(spokenMoveText("Nf3", "ja")).toBe("ナイト f3");
    expect(spokenMoveText("Nf3", "es")).toBe("caballo f3");
    expect(spokenMoveText("Nf3", "pt-BR")).toBe("cavalo f3");
  });

  it("reads a pawn move as its square alone", () => {
    expect(spokenMoveText("e4", "en")).toBe("e4");
  });

  it("says the capture, with the file a pawn captures from", () => {
    expect(spokenMoveText("Bxc4", "en")).toBe("bishop takes c4");
    expect(spokenMoveText("exd5", "en")).toBe("e takes d5");
    expect(spokenMoveText("exd5", "ja")).toBe("e テイク d5");
  });

  it("keeps the square or file that tells two pieces apart", () => {
    expect(spokenMoveText("Nbd2", "en")).toBe("knight b d2");
    expect(spokenMoveText("R1xe2", "en")).toBe("rook 1 takes e2");
  });

  it("ends with check or checkmate", () => {
    expect(spokenMoveText("Qh5+", "en")).toBe("queen h5, check");
    expect(spokenMoveText("Qxf7#", "en")).toBe("queen takes f7, checkmate");
    expect(spokenMoveText("Qxf7#", "ja")).toBe(
      "クイーン テイク f7, チェックメイト",
    );
  });

  it("names castling by its side", () => {
    expect(spokenMoveText("O-O", "en")).toBe("castles kingside");
    expect(spokenMoveText("O-O-O+", "es")).toBe("enroque largo, jaque");
  });

  it("names the piece a pawn promotes to", () => {
    expect(spokenMoveText("e8=Q", "en")).toBe("e8 promotes to queen");
    expect(spokenMoveText("bxa1=N+", "ja")).toBe(
      "b テイク a1 ナイトに昇格, チェック",
    );
  });

  it("returns what is not a move as it is", () => {
    expect(spokenMoveText("resigns", "en")).toBe("resigns");
  });
});
