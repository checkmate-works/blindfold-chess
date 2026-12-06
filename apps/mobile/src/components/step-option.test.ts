import { describe, expect, it } from "vitest";

import { stepOption } from "./step-option";

const OPTIONS = [5, 10, 15, 20];

describe("stepOption", () => {
  it("moves one option up or down", () => {
    expect(stepOption(OPTIONS, 10, 1)).toBe(15);
    expect(stepOption(OPTIONS, 10, -1)).toBe(5);
  });

  it("stops at either end", () => {
    expect(stepOption(OPTIONS, 20, 1)).toBeNull();
    expect(stepOption(OPTIONS, 5, -1)).toBeNull();
  });

  it("steps from an unlisted value to the nearest option on that side", () => {
    expect(stepOption(OPTIONS, 12, 1)).toBe(15);
    expect(stepOption(OPTIONS, 12, -1)).toBe(10);
    expect(stepOption(OPTIONS, 1, 1)).toBe(5);
    expect(stepOption(OPTIONS, 99, -1)).toBe(20);
    expect(stepOption(OPTIONS, 99, 1)).toBeNull();
  });
});
