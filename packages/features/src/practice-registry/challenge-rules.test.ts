import { describe, expect, it } from "vitest";

import { MISTAKE_LIMIT, challengeLives } from "./challenge-rules";

describe("challengeLives", () => {
  it("starts with every life and loses one per mistake", () => {
    expect(challengeLives(0)).toEqual({
      remaining: MISTAKE_LIMIT,
      max: MISTAKE_LIMIT,
    });
    expect(challengeLives(1)).toEqual({
      remaining: MISTAKE_LIMIT - 1,
      max: MISTAKE_LIMIT,
    });
  });

  it("never goes below zero past the limit", () => {
    expect(challengeLives(MISTAKE_LIMIT).remaining).toBe(0);
    expect(challengeLives(MISTAKE_LIMIT + 2).remaining).toBe(0);
  });
});
