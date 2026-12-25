import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ StyleSheet: { absoluteFill: {} } }));
vi.mock("react-native-svg", () => ({
  default: null,
  Circle: null,
  Path: null,
}));
vi.mock("../../components", () => ({ StaticBoard: null }));
vi.mock("../../components/use-fen-squares", () => ({ useFenSquares: null }));

import { arrowPath } from "./ChunkBoard";

/** The numbers of a path, in order. */
const numbers = (d: string) => d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];

describe("an arrow's outline", () => {
  it("ends with its tip on the centre of the square it points at", () => {
    // a1's centre is (6.25, 93.75) and a8's (6.25, 6.25) in the 0–100 space.
    const [sx, sy, , , , , tipX, tipY] = numbers(arrowPath("a1", "a8") ?? "");
    expect(sx).toBeCloseTo(6.25);
    expect(sy).toBeLessThan(93.75);
    expect(tipX).toBeCloseTo(6.25);
    expect(tipY).toBeCloseTo(6.25);
  });

  it("has a head as wide to one side of the line as to the other", () => {
    const [, , baseX, , leftX, , , , rightX] = numbers(
      arrowPath("a1", "a8") ?? "",
    );
    expect(leftX! - baseX!).toBeCloseTo(baseX! - rightX!);
    expect(leftX).not.toBeCloseTo(rightX!);
  });

  it("is nothing for an arrow from a square to itself", () => {
    expect(arrowPath("e4", "e4")).toBeNull();
  });
});
