import { describe, expect, it } from "vitest";

import {
  EARNED_RANK_SLUGS,
  RANK_REQUIREMENTS,
  achievedRankCount,
  challengeNameKey,
  highestEarnedRank,
  isRankSlug,
  isRequirementPlayableOnMobile,
  nextRankSlug,
  previousRankSlug,
  rankStanding,
} from "./ranks";

describe("challengeNameKey", () => {
  it("names a module's default leaderboard by the module alone", () => {
    expect(challengeNameKey("square_colors", "default")).toBe("square_colors");
  });

  it("joins the module and any other leaderboard", () => {
    expect(challengeNameKey("coordinate_quiz", "white")).toBe(
      "coordinate_quiz_white",
    );
    expect(challengeNameKey("legal_moves", "king")).toBe("legal_moves_king");
    expect(challengeNameKey("coordinate_quiz", "")).toBe("coordinate_quiz_");
  });

  it("has a key for every challenge requirement", () => {
    const keys = EARNED_RANK_SLUGS.flatMap((slug) =>
      RANK_REQUIREMENTS[slug].flatMap((r) =>
        r.type === "challenge_score"
          ? [challengeNameKey(r.menuType, r.leaderboardKey)]
          : [],
      ),
    );
    expect(keys).toEqual([
      "square_colors",
      "coordinate_quiz_white",
      "legal_moves_king",
      "legal_moves_knight",
      "legal_moves_bishop",
      "route_planner_knight",
      "route_planner_bishop",
    ]);
  });
});

describe("rankStanding", () => {
  it("treats every rank up to the highest held as achieved", () => {
    expect(rankStanding("5kyu", "3kyu")).toBe("achieved");
    expect(rankStanding("3kyu", "3kyu")).toBe("achieved");
    expect(rankStanding("2kyu", "3kyu")).toBe("next");
    expect(rankStanding("1kyu", "3kyu")).toBe("locked");
  });

  it("reads no rank as mukyu, so 5kyu is next", () => {
    expect(rankStanding("mukyu", undefined)).toBe("achieved");
    expect(rankStanding("5kyu", undefined)).toBe("next");
    expect(rankStanding("4kyu", undefined)).toBe("locked");
  });
});

describe("previousRankSlug", () => {
  it("is the rank right below", () => {
    expect(previousRankSlug("2kyu")).toBe("3kyu");
    expect(previousRankSlug("5kyu")).toBe("mukyu");
  });

  it("is undefined below mukyu", () => {
    expect(previousRankSlug("mukyu")).toBeUndefined();
  });
});

describe("nextRankSlug", () => {
  it("is the rank right above the highest held", () => {
    expect(nextRankSlug(undefined)).toBe("5kyu");
    expect(nextRankSlug("mukyu")).toBe("5kyu");
    expect(nextRankSlug("1kyu")).toBe("1dan");
  });

  it("is undefined once 1dan is held", () => {
    expect(nextRankSlug("1dan")).toBeUndefined();
  });
});

describe("achievedRankCount", () => {
  it("counts earned ranks only", () => {
    expect(achievedRankCount(undefined)).toBe(0);
    expect(achievedRankCount("5kyu")).toBe(1);
    expect(achievedRankCount("1dan")).toBe(EARNED_RANK_SLUGS.length);
  });
});

describe("isRankSlug", () => {
  it("accepts known slugs only", () => {
    expect(isRankSlug("2kyu")).toBe(true);
    expect(isRankSlug("2dan")).toBe(false);
    expect(isRankSlug(null)).toBe(false);
  });
});

describe("RANK_REQUIREMENTS", () => {
  it("gives every earned rank at least one requirement", () => {
    for (const slug of EARNED_RANK_SLUGS) {
      expect(RANK_REQUIREMENTS[slug].length).toBeGreaterThan(0);
    }
  });

  it("makes every rank earnable on mobile, 1kyu and 1dan included", () => {
    const playable = EARNED_RANK_SLUGS.filter((slug) =>
      RANK_REQUIREMENTS[slug].every(isRequirementPlayableOnMobile),
    );
    expect(playable).toEqual([...EARNED_RANK_SLUGS]);
  });

  it("asks 2kyu for its two exam problems, position memory and a puzzle", () => {
    expect(RANK_REQUIREMENTS["2kyu"]).toEqual([
      { type: "exam_problem", exam: "2kyu", problem: "position_memory" },
      { type: "exam_problem", exam: "2kyu", problem: "puzzle" },
    ]);
  });

  it("does not ask any rank to post content", () => {
    const types = EARNED_RANK_SLUGS.flatMap((slug) =>
      RANK_REQUIREMENTS[slug].map((r): string => r.type),
    );
    expect(types).not.toContain("position_submission_count");
  });
});

describe("highestEarnedRank", () => {
  it("goes by the ladder, not by the order given or by what is missing below", () => {
    expect(highestEarnedRank(["1dan", "5kyu"])).toBe("1dan");
    expect(highestEarnedRank(["4kyu", "2kyu", "3kyu"])).toBe("2kyu");
  });

  it("ignores mukyu and unknown slugs", () => {
    expect(highestEarnedRank(["mukyu", "9dan", "5kyu"])).toBe("5kyu");
    expect(highestEarnedRank(["mukyu", "9dan"])).toBeUndefined();
    expect(highestEarnedRank([])).toBeUndefined();
  });
});
