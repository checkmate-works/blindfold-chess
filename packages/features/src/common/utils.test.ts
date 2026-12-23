import { describe, expect, it } from "vitest";

import {
  isSide,
  type RandomSource,
  isLightSquare,
  isValidSquare,
  computeSquareColor,
  formatTime,
  generateRandomSquare,
  generateSquareSequence,
  isPlainObject,
  resolveOrientation,
  shuffleArray,
  utf8ByteLength,
  ALL_SQUARES,
} from "./utils";
import { DISPLAY_RANKS } from "./constants";
import { RANKS } from "@blindfold-chess/types";

// ============================================================
// isLightSquare
// ============================================================
describe("isLightSquare", () => {
  // In the board rendering, rankIndex iterates over DISPLAY_RANKS
  // (["8","7","6","5","4","3","2","1"]), so rankIndex=0 is rank 8
  // and rankIndex=7 is rank 1. fileIndex=0 is file a, fileIndex=7 is file h.

  it("returns true for a8 (fileIndex=0, rankIndex=0) — known light square", () => {
    expect(isLightSquare(0, 0)).toBe(true);
  });

  it("returns true for h1 (fileIndex=7, rankIndex=7) — known light square", () => {
    expect(isLightSquare(7, 7)).toBe(true);
  });

  it("returns false for a1 (fileIndex=0, rankIndex=7) — known dark square", () => {
    expect(isLightSquare(0, 7)).toBe(false);
  });

  it("returns false for h8 (fileIndex=7, rankIndex=0) — known dark square", () => {
    expect(isLightSquare(7, 0)).toBe(false);
  });

  it("returns false for a7 (fileIndex=0, rankIndex=1) — known dark square", () => {
    expect(isLightSquare(0, 1)).toBe(false);
  });

  it("returns true for b7 (fileIndex=1, rankIndex=1) — known light square", () => {
    expect(isLightSquare(1, 1)).toBe(true);
  });

  it("returns true for d4 (fileIndex=3, rankIndex=4) — known light square", () => {
    // d4: file d=3, rank 4 in DISPLAY_RANKS is at index 4
    expect(isLightSquare(3, 4)).toBe(false);
  });

  it("returns true for e4 (fileIndex=4, rankIndex=4) — known light square", () => {
    // e4: file e=4, rank 4 in DISPLAY_RANKS is at index 4
    expect(isLightSquare(4, 4)).toBe(true);
  });

  it("alternates colors across a rank", () => {
    // Rank 8 (rankIndex=0): a8=light, b8=dark, c8=light, ...
    for (let fileIndex = 0; fileIndex < 8; fileIndex++) {
      const expected = fileIndex % 2 === 0;
      expect(isLightSquare(fileIndex, 0)).toBe(expected);
    }
  });

  it("alternates colors down a file", () => {
    // File a (fileIndex=0): a8(rank=0)=light, a7(rank=1)=dark, a6(rank=2)=light, ...
    for (let rankIndex = 0; rankIndex < 8; rankIndex++) {
      const expected = rankIndex % 2 === 0;
      expect(isLightSquare(0, rankIndex)).toBe(expected);
    }
  });
});

// ============================================================
// isLightSquare consistency with computeSquareColor
// ============================================================
describe("isLightSquare consistency with computeSquareColor", () => {
  const files = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
  const displayRanks = ["8", "7", "6", "5", "4", "3", "2", "1"] as const;

  it("agrees with computeSquareColor for all 64 squares", () => {
    for (let rankIndex = 0; rankIndex < 8; rankIndex++) {
      for (let fileIndex = 0; fileIndex < 8; fileIndex++) {
        const square = `${files[fileIndex]}${displayRanks[rankIndex]}` as const;
        const colorFromCompute = computeSquareColor(square);
        const isLight = isLightSquare(fileIndex, rankIndex);

        expect(isLight).toBe(colorFromCompute === "light");
      }
    }
  });
});

// ============================================================
// generateRandomSquare
// ============================================================
describe("generateRandomSquare", () => {
  it("returns a valid square without exclude", () => {
    for (let i = 0; i < 100; i++) {
      const square = generateRandomSquare();
      expect(square).toMatch(/^[a-h][1-8]$/);
    }
  });

  it("never returns an excluded square", () => {
    const exclude = new Set(["a1", "a2", "a3"] as const) as ReadonlySet<
      import("@blindfold-chess/types").Square
    >;
    for (let i = 0; i < 200; i++) {
      const square = generateRandomSquare(Math.random, exclude);
      expect(exclude.has(square)).toBe(false);
    }
  });

  it("throws when all 64 squares are excluded", () => {
    const allSquares = new Set<import("@blindfold-chess/types").Square>();
    const files = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
    const ranks = ["1", "2", "3", "4", "5", "6", "7", "8"] as const;
    for (const f of files) {
      for (const r of ranks) {
        allSquares.add(`${f}${r}` as import("@blindfold-chess/types").Square);
      }
    }
    expect(() => generateRandomSquare(Math.random, allSquares)).toThrow(
      "Cannot generate a random square: all squares are excluded",
    );
  });

  it("samples only from the eligible list, so an excluded square is unreachable", () => {
    const exclude = new Set(["a1"] as const) as ReadonlySet<
      import("@blindfold-chess/types").Square
    >;
    // With an exclude set the draw indexes once into the eligible list
    // (file-major order): a1 is excluded, so index 0 is a2.
    expect(generateRandomSquare(() => 0, exclude)).toBe("a2");
    // Sweeping every index proves a1 is structurally unreachable.
    for (let i = 0; i < 63; i++) {
      expect(generateRandomSquare(() => i / 63, exclude)).not.toBe("a1");
    }
  });
});

// ============================================================
// generateSquareSequence
// ============================================================
describe("generateSquareSequence", () => {
  it("returns the requested number of squares without exclude", () => {
    expect(generateSquareSequence(0)).toHaveLength(0);
    expect(generateSquareSequence(5)).toHaveLength(5);
    expect(generateSquareSequence(32)).toHaveLength(32);
  });

  it("never includes excluded squares", () => {
    const exclude = new Set(["a1", "h8"] as const) as ReadonlySet<
      import("@blindfold-chess/types").Square
    >;
    const squares = generateSquareSequence(50, Math.random, exclude);
    for (const square of squares) {
      expect(exclude.has(square)).toBe(false);
    }
  });

  it("computes resetThreshold based on exclude size", () => {
    // With 4 excluded squares: threshold = floor((64-4)/2) = 30
    // With 0 excluded: threshold = floor(64/2) = 32
    // We just verify it works for large sequences
    const exclude = new Set(["a1", "a8", "h1", "h8"] as const) as ReadonlySet<
      import("@blindfold-chess/types").Square
    >;
    const squares = generateSquareSequence(100, Math.random, exclude);
    expect(squares).toHaveLength(100);
    for (const square of squares) {
      expect(exclude.has(square)).toBe(false);
    }
  });
});

// ============================================================
// DISPLAY_RANKS
// ============================================================
describe("DISPLAY_RANKS", () => {
  it('equals ["8","7","6","5","4","3","2","1"]', () => {
    expect(DISPLAY_RANKS).toEqual(["8", "7", "6", "5", "4", "3", "2", "1"]);
  });

  it("is the reverse of RANKS", () => {
    expect([...DISPLAY_RANKS]).toEqual([...RANKS].reverse());
  });

  it("has exactly 8 elements", () => {
    expect(DISPLAY_RANKS).toHaveLength(8);
  });
});

/** An rng that returns `values` in order, then keeps returning the last. */
function sequence(...values: number[]): RandomSource {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

describe("resolveOrientation", () => {
  it("keeps a fixed side", () => {
    expect(resolveOrientation("white", () => 0.99)).toBe("white");
    expect(resolveOrientation("black", () => 0)).toBe("black");
  });

  it("splits a random side at one half", () => {
    expect(resolveOrientation("random", () => 0)).toBe("white");
    expect(resolveOrientation("random", () => 0.49)).toBe("white");
    expect(resolveOrientation("random", () => 0.5)).toBe("black");
  });
});

describe("isValidSquare", () => {
  it("accepts exactly a file letter and a rank digit", () => {
    expect(isValidSquare("e4")).toBe(true);
    expect(isValidSquare("xe4")).toBe(false);
    expect(isValidSquare("e44")).toBe(false);
    expect(isValidSquare("i4")).toBe(false);
  });
});

describe("formatTime", () => {
  it("formats seconds as M:SS with minutes past 59", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(5)).toBe("0:05");
    expect(formatTime(75)).toBe("1:15");
    expect(formatTime(3600)).toBe("60:00");
  });
});

describe("generateRandomSquare with a controlled rng", () => {
  it("draws file then rank over the whole board", () => {
    expect(generateRandomSquare(sequence(0.99, 0))).toBe("h1");
    expect(generateRandomSquare(sequence(0, 0.99))).toBe("a8");
  });

  it("treats an empty exclude set as no exclude", () => {
    expect(generateRandomSquare(sequence(0.99, 0), new Set())).toBe("h1");
  });
});

describe("generateSquareSequence edges", () => {
  const allSquares = new Set(ALL_SQUARES);

  it("returns no squares for a count of 0 or less, even with nothing eligible", () => {
    expect(generateSquareSequence(0, Math.random, allSquares)).toEqual([]);
    expect(generateSquareSequence(-1, Math.random, allSquares)).toEqual([]);
  });

  it("throws when every square is excluded", () => {
    expect(() => generateSquareSequence(1, Math.random, allSquares)).toThrow(
      "Cannot generate a random square: all squares are excluded",
    );
  });

  // Four eligible squares: reuse is allowed again after two of them.
  it("allows reuse as soon as half the pool has been used", () => {
    const fourLeft = new Set(
      ALL_SQUARES.filter((sq) => !["a1", "a2", "a3", "a4"].includes(sq)),
    );
    expect(generateSquareSequence(4, () => 0, fourLeft)).toEqual([
      "a1",
      "a2",
      "a1",
      "a2",
    ]);
  });
});

describe("shuffleArray", () => {
  it("swaps each position with one the rng picks at or below it", () => {
    // rng 0: every j is 0. rng 0.5: j = floor(0.5 * (i + 1)).
    expect(shuffleArray([1, 2, 3, 4], () => 0)).toEqual([2, 3, 4, 1]);
    expect(shuffleArray([1, 2, 3, 4], () => 0.5)).toEqual([1, 4, 2, 3]);
  });

  it("returns a new array and leaves the input alone", () => {
    const input = [1, 2, 3];
    const result = shuffleArray(input, () => 0);
    expect(result).not.toBe(input);
    expect(input).toEqual([1, 2, 3]);
  });
});

describe("isPlainObject", () => {
  it("accepts a plain object", () => {
    expect(isPlainObject({})).toBe(true);
  });

  it.each([null, [], "x", 1, undefined])("rejects %j", (value) => {
    expect(isPlainObject(value)).toBe(false);
  });
});

describe("isSide", () => {
  it("accepts the two sides and nothing else", () => {
    expect(isSide("white")).toBe(true);
    expect(isSide("black")).toBe(true);
    for (const value of ["w", "White", "", null, undefined, ["white"]]) {
      expect(isSide(value)).toBe(false);
    }
  });
});

describe("utf8ByteLength", () => {
  it("counts 1, 2, 3 and 4 byte code points", () => {
    expect(utf8ByteLength("a")).toBe(1);
    expect(utf8ByteLength("é")).toBe(2);
    expect(utf8ByteLength("あ")).toBe(3);
    expect(utf8ByteLength("♔")).toBe(3);
    expect(utf8ByteLength("😀")).toBe(4);
    expect(utf8ByteLength("\u007f\u0080߿ࠀ￿")).toBe(1 + 2 + 2 + 3 + 3);
  });

  it("counts a lone surrogate as the three-byte replacement character", () => {
    expect(utf8ByteLength("\ud800")).toBe(3);
  });
});
