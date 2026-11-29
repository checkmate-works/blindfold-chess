import { describe, expect, it } from "vitest";

import {
  pieceReach,
  squareCentre,
  squareOrigin,
  squaresBetween,
  tableArrow,
} from "../visual-aids/geometry";

describe("guide board geometry", () => {
  it("places a8 at the origin and h1 at the far corner, White at the bottom", () => {
    expect(squareOrigin("a8")).toEqual({ x: 0, y: 0 });
    expect(squareOrigin("h1")).toEqual({ x: 87.5, y: 87.5 });
    expect(squareOrigin("e4")).toEqual({ x: 50, y: 50 });
    expect(squareCentre("a1")).toEqual({ x: 6.25, y: 93.75 });
  });

  it("walks straight and diagonal lines in both directions", () => {
    expect(squaresBetween("a1", "a4")).toEqual(["a1", "a2", "a3", "a4"]);
    expect(squaresBetween("h8", "e8")).toEqual(["h8", "g8", "f8", "e8"]);
    expect(squaresBetween("a1", "h8")).toEqual([
      "a1",
      "b2",
      "c3",
      "d4",
      "e5",
      "f6",
      "g7",
      "h8",
    ]);
    expect(squaresBetween("h1", "f3")).toEqual(["h1", "g2", "f3"]);
  });

  it("stops a corner piece's reach at the edges", () => {
    expect(pieceReach("n", "a1").sort()).toEqual(["b3", "c2"]);
    expect(pieceReach("k", "h8").sort()).toEqual(["g7", "g8", "h7"]);
    expect(pieceReach("r", "a1")).toHaveLength(14);
    expect(pieceReach("b", "h1")).toEqual([
      "g2",
      "f3",
      "e4",
      "d5",
      "c6",
      "b7",
      "a8",
    ]);
  });

  it("draws a table arrow from centre to centre", () => {
    const arrow = tableArrow("a1", "h8");
    expect([arrow.x1, arrow.y1, arrow.x2, arrow.y2]).toEqual([
      6.25, 93.75, 93.75, 6.25,
    ]);
  });
});
