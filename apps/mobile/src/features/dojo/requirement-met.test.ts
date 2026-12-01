import { describe, expect, it } from "vitest";

import { challengeRequirementMet, examRequirementMet } from "./requirement-met";

const squareColors = {
  menuType: "square_colors",
  leaderboardKey: "default",
  highest: "mukyu",
  granted: [],
} as const;

describe("challengeRequirementMet", () => {
  it("names the requirement a run reaches the bar of for the first time", () => {
    const met = challengeRequirementMet({
      ...squareColors,
      currentScore: 15,
      previousBestScore: 14,
    });
    expect(met?.rank).toBe("5kyu");
    expect(met?.requirement).toMatchObject({
      menuType: "square_colors",
      minScore: 15,
    });
  });

  it("counts a first run that reaches the bar", () => {
    expect(
      challengeRequirementMet({
        ...squareColors,
        currentScore: 20,
        previousBestScore: undefined,
      })?.rank,
    ).toBe("5kyu");
  });

  it("says nothing when the best before the run already reached the bar", () => {
    expect(
      challengeRequirementMet({
        ...squareColors,
        currentScore: 20,
        previousBestScore: 15,
      }),
    ).toBeUndefined();
  });

  it("says nothing for a run under the bar", () => {
    expect(
      challengeRequirementMet({
        ...squareColors,
        currentScore: 14,
        previousBestScore: 3,
      }),
    ).toBeUndefined();
  });

  it("says nothing for a requirement of a rank already held", () => {
    expect(
      challengeRequirementMet({
        ...squareColors,
        highest: "5kyu",
        currentScore: 15,
        previousBestScore: 10,
      }),
    ).toBeUndefined();
  });

  it("leaves a run that granted a rank to the rank-up sheet", () => {
    expect(
      challengeRequirementMet({
        ...squareColors,
        granted: ["5kyu"],
        currentScore: 15,
        previousBestScore: 10,
      }),
    ).toBeUndefined();
  });

  it("matches the requirement on the leaderboard key as well as the menu", () => {
    const base = {
      menuType: "legal_moves",
      highest: "5kyu",
      granted: [],
      currentScore: 12,
      previousBestScore: 9,
    } as const;
    expect(
      challengeRequirementMet({ ...base, leaderboardKey: "bishop" })
        ?.requirement,
    ).toMatchObject({ leaderboardKey: "bishop", minScore: 10 });
    expect(
      challengeRequirementMet({ ...base, leaderboardKey: "king" }),
    ).toBeUndefined();
  });

  it("says nothing without the run's score or key", () => {
    expect(
      challengeRequirementMet({
        ...squareColors,
        currentScore: undefined,
        previousBestScore: undefined,
      }),
    ).toBeUndefined();
    expect(
      challengeRequirementMet({
        ...squareColors,
        leaderboardKey: undefined,
        currentScore: 20,
        previousBestScore: undefined,
      }),
    ).toBeUndefined();
  });
});

describe("examRequirementMet", () => {
  const pass = {
    exam: "2kyu",
    kind: "puzzle",
    passed: true,
    recorded: true,
    wasMet: false,
    granted: [],
  } as const;

  it("names the exam problem a recorded pass met for the first time", () => {
    expect(examRequirementMet(pass)).toEqual({
      rank: "2kyu",
      requirement: { type: "exam_problem", exam: "2kyu", problem: "puzzle" },
    });
  });

  it("says nothing for a problem passed before", () => {
    expect(examRequirementMet({ ...pass, wasMet: true })).toBeUndefined();
  });

  it("says nothing for a failed or unrecorded answer", () => {
    expect(examRequirementMet({ ...pass, passed: false })).toBeUndefined();
    expect(examRequirementMet({ ...pass, recorded: false })).toBeUndefined();
  });

  it("leaves a pass that granted the rank to the rank-up sheet", () => {
    expect(examRequirementMet({ ...pass, granted: ["2kyu"] })).toBeUndefined();
  });
});
