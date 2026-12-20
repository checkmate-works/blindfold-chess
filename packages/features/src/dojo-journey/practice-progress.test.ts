import { describe, expect, it } from "vitest";

import { buildRankJourney, type JourneyInput } from "./journey";
import { challengeKey } from "./steps";
import type { EarnedRankSlug } from "../dojo-ranks/ranks";
import { practiceProgress, practiceProgressMark } from "./practice-progress";

function journey(rank: EarnedRankSlug, input: Partial<JourneyInput> = {}) {
  return buildRankJourney(rank, {
    highest: undefined,
    completedSteps: new Set(),
    attemptedChallenges: new Set(),
    bestScores: [],
    guidePageCounts: {},
    ...input,
  });
}

describe("practiceProgress", () => {
  it("counts each challenge of the practice on the rank as one step", () => {
    const fourKyu = journey("4kyu", {
      attemptedChallenges: new Set([challengeKey("legal_moves", "king")]),
    });
    expect(practiceProgress(fourKyu, "legal_moves")).toEqual({
      done: 1,
      total: 3,
    });
  });

  it("counts a challenge with a server score as tried, as the rank card does", () => {
    const fiveKyu = journey("5kyu", {
      bestScores: [
        { menuType: "square_colors", leaderboardKey: "default", score: 3 },
      ],
    });
    expect(practiceProgress(fiveKyu, "square_colors")).toEqual({
      done: 1,
      total: 1,
    });
    expect(practiceProgress(fiveKyu, "coordinate_quiz")).toEqual({
      done: 0,
      total: 1,
    });
  });

  it("has nothing for a practice the rank asks no challenge of", () => {
    // 2kyu asks for position memory as an exam problem, not a challenge.
    expect(
      practiceProgress(journey("2kyu"), "position_memory"),
    ).toBeUndefined();
    expect(practiceProgress(journey("5kyu"), "legal_moves")).toBeUndefined();
  });

  it("agrees with the rank's practice stage total", () => {
    const fourKyu = journey("4kyu");
    const stage = fourKyu.stages.find((s) => s.stage === "practice");
    expect(practiceProgress(fourKyu, "legal_moves")?.total).toBe(stage?.total);
  });
});

describe("practiceProgressMark", () => {
  it("is the done mark for a single challenge once tried, and nothing before", () => {
    expect(practiceProgressMark({ done: 1, total: 1 })).toEqual({
      kind: "done",
    });
    expect(practiceProgressMark({ done: 0, total: 1 })).toBeUndefined();
  });

  it("counts several challenges from the start", () => {
    expect(practiceProgressMark({ done: 0, total: 3 })).toEqual({
      kind: "count",
      done: 0,
      total: 3,
    });
  });

  it("is the done mark, not N / N, once every one of several challenges is tried", () => {
    expect(practiceProgressMark({ done: 3, total: 3 })).toEqual({
      kind: "done",
    });
  });

  it("is nothing for a practice without challenges", () => {
    expect(practiceProgressMark(undefined)).toBeUndefined();
  });
});
