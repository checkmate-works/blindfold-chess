import { getExpForLevel } from "@blindfold-chess/features/exp";
import { describe, expect, it } from "vitest";

import { levelBarOf } from "./level-progress";

describe("levelBarOf", () => {
  it("starts a new account at level 0 with an empty bar", () => {
    const bar = levelBarOf(0);
    expect(bar.level).toBe(0);
    expect(bar.current).toBe(0);
    expect(bar.ratio).toBe(0);
    expect(bar.remaining).toBe(bar.span);
    expect(bar.span).toBe(getExpForLevel(1));
  });

  it("counts Exp from the start of the current level", () => {
    const start = getExpForLevel(5);
    const next = getExpForLevel(6);
    const bar = levelBarOf(start + 10);
    expect(bar.level).toBe(5);
    expect(bar.current).toBe(10);
    expect(bar.span).toBe(next - start);
    expect(bar.remaining).toBe(next - start - 10);
    expect(bar.ratio).toBeCloseTo(10 / (next - start));
  });

  it("empties the bar again exactly on reaching a level", () => {
    const bar = levelBarOf(getExpForLevel(3));
    expect(bar.level).toBe(3);
    expect(bar.current).toBe(0);
    expect(bar.ratio).toBe(0);
  });

  it("treats a negative total as none", () => {
    expect(levelBarOf(-5)).toEqual(levelBarOf(0));
  });
});
