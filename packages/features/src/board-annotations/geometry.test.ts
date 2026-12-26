import { describe, expect, it } from "vitest";

import { arrowOutline } from "./geometry";

/** The numbers of a path, in order. */
const numbers = (d: string | null) =>
  d?.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];

describe("an arrow's outline", () => {
  const start = { x: 5, y: 75 };
  const end = { x: 5, y: 5 };

  it("starts just out of the source's centre and ends with its tip on the target's", () => {
    const [sx, sy, , , , , tipX, tipY] = numbers(arrowOutline(start, end, 1));
    expect([sx, sy]).toEqual([5, 74]);
    expect([tipX, tipY]).toEqual([5, 5]);
  });

  it("has a head as wide to one side of the line as to the other", () => {
    const [, , baseX, , leftX, , , , rightX] = numbers(
      arrowOutline(start, end, 1),
    );
    expect(leftX! - baseX!).toBeCloseTo(baseX! - rightX!);
    expect(leftX).not.toBeCloseTo(rightX!);
  });

  it("scales with the drawing space", () => {
    const double = arrowOutline({ x: 10, y: 150 }, { x: 10, y: 10 }, 2);
    numbers(arrowOutline(start, end, 1)).forEach((n, i) =>
      expect(numbers(double)[i]).toBeCloseTo(n * 2),
    );
  });

  it("is nothing for an arrow from a square to itself", () => {
    expect(arrowOutline(start, start, 1)).toBeNull();
  });
});
