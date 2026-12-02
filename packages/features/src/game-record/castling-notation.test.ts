import { describe, expect, it } from "vitest";

import { castlingSideOf } from "./castling-notation";

describe("castlingSideOf", () => {
  it("reads short and long castling with the letter O", () => {
    expect(castlingSideOf("O-O")).toBe("kingside");
    expect(castlingSideOf("O-O-O")).toBe("queenside");
  });

  it("reads castling typed with the digit zero", () => {
    expect(castlingSideOf("0-0")).toBe("kingside");
    expect(castlingSideOf("0-0-0")).toBe("queenside");
  });

  it("reads lower-case and mixed spellings", () => {
    expect(castlingSideOf("o-o")).toBe("kingside");
    expect(castlingSideOf("O-0-o")).toBe("queenside");
  });

  it("is null for anything that is not castling", () => {
    expect(castlingSideOf("O-O+")).toBeNull();
    expect(castlingSideOf("OO")).toBeNull();
    expect(castlingSideOf("O-O-O-O")).toBeNull();
    expect(castlingSideOf("e2-e4")).toBeNull();
    expect(castlingSideOf("")).toBeNull();
  });
});
