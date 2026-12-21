import { describe, expect, it } from "vitest";

import { difficultyRung, practiceLevel } from "./levels";

describe("practiceLevel", () => {
  it("files each module under its band", () => {
    expect(practiceLevel("coordinate_quiz")).toBe("beginner");
    expect(practiceLevel("route_planner")).toBe("intermediate");
    expect(practiceLevel("puzzle")).toBe("advanced");
    expect(practiceLevel("recall")).toBe("expert");
    expect(practiceLevel("fen")).toBe("introduction");
  });
});

describe("difficultyRung", () => {
  it("counts the bands on the scale from zero and puts Introduction off it", () => {
    expect(difficultyRung("beginner")).toBe(0);
    expect(difficultyRung("expert")).toBe(3);
    expect(difficultyRung("introduction")).toBe(-1);
  });
});
