import { describe, expect, it } from "vitest";

import {
  practiceMenuTypesForRank,
  rankForPracticeMenuType,
} from "./practice-ranks";
import { RANK_SLUGS } from "./ranks";

describe("rankForPracticeMenuType", () => {
  it("puts the two introductory practices in mukyu", () => {
    expect(rankForPracticeMenuType("algebraic_notation")).toBe("mukyu");
    expect(rankForPracticeMenuType("quadrant_anchors")).toBe("mukyu");
  });

  it("puts a practice in the lowest rank whose requirements name it", () => {
    expect(rankForPracticeMenuType("square_colors")).toBe("5kyu");
    expect(rankForPracticeMenuType("coordinate_quiz")).toBe("5kyu");
    expect(rankForPracticeMenuType("route_planner")).toBe("3kyu");
  });

  it("counts a practice named by several requirements of one rank once, in that rank", () => {
    expect(rankForPracticeMenuType("legal_moves")).toBe("4kyu");
  });

  it("puts position memory and puzzle in 2kyu through the 2kyu exam problems", () => {
    expect(rankForPracticeMenuType("position_memory")).toBe("2kyu");
    expect(rankForPracticeMenuType("puzzle")).toBe("2kyu");
  });

  it("returns undefined for a practice no requirement names", () => {
    expect(rankForPracticeMenuType("no_such_practice")).toBeUndefined();
  });
});

describe("practiceMenuTypesForRank", () => {
  it("lists the two introductory practices for mukyu, notation first", () => {
    expect(practiceMenuTypesForRank("mukyu")).toEqual([
      "algebraic_notation",
      "quadrant_anchors",
    ]);
  });

  it("lists the practice of each challenge requirement in requirement order", () => {
    expect(practiceMenuTypesForRank("5kyu")).toEqual([
      "square_colors",
      "coordinate_quiz",
    ]);
  });

  it("lists a practice named by several requirements of one rank once", () => {
    expect(practiceMenuTypesForRank("4kyu")).toEqual(["legal_moves"]);
    expect(practiceMenuTypesForRank("3kyu")).toEqual(["route_planner"]);
  });

  it("reads each exam problem kind as the practice of the same name", () => {
    expect(practiceMenuTypesForRank("2kyu")).toEqual([
      "position_memory",
      "puzzle",
    ]);
  });

  it("lists nothing for the ranks earned by playing games", () => {
    expect(practiceMenuTypesForRank("1kyu")).toEqual([]);
    expect(practiceMenuTypesForRank("1dan")).toEqual([]);
  });

  it("agrees with rankForPracticeMenuType on every practice it lists", () => {
    for (const rank of RANK_SLUGS) {
      for (const menuType of practiceMenuTypesForRank(rank)) {
        expect(rankForPracticeMenuType(menuType)).toBe(rank);
      }
    }
  });
});
