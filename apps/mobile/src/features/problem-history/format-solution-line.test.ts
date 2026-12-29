import { describe, expect, it } from "vitest";

import { formatSolutionLine } from "./format-solution-line";

describe("formatSolutionLine", () => {
  it("separates the moves by a space and puts a note in brackets after its move", () => {
    expect(
      formatSolutionLine([
        { san: "Qh7+", note: "the only check" },
        { san: "Kf8", note: null },
        { san: "Qh8#", note: null },
      ]),
    ).toBe("Qh7+ (the only check) Kf8 Qh8#");
  });

  it("writes no brackets for an empty note", () => {
    expect(formatSolutionLine([{ san: "Kf8", note: "" }])).toBe("Kf8");
  });

  it("is an empty string for an empty line", () => {
    expect(formatSolutionLine([])).toBe("");
  });
});
