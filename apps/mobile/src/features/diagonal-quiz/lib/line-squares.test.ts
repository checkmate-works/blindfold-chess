import { describe, expect, it } from "vitest";

import { lineSquares } from "./line-squares";

describe("lineSquares", () => {
  it("splits a line into its two ends", () => {
    expect(lineSquares("c1-h6")).toEqual(["c1", "h6"]);
  });

  it("keeps a one-square line as one square", () => {
    expect(lineSquares("a8")).toEqual(["a8"]);
  });

  it("has no squares for a missing or empty answer", () => {
    expect(lineSquares(undefined)).toEqual([]);
    expect(lineSquares("")).toEqual([]);
  });

  it("drops an empty end left by a stray dash", () => {
    expect(lineSquares("c1-")).toEqual(["c1"]);
  });
});
