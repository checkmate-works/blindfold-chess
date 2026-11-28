import { describe, expect, it } from "vitest";

import type { ExpActivity } from "./activity-api";
import {
  activityChallengeOf,
  activityDays,
  activityPracticeOf,
  activityShares,
} from "./activity-week";

describe("activityPracticeOf", () => {
  it("finds challenges and free-play practices alike", () => {
    expect(activityPracticeOf("legal_moves")?.slug).toBe("legal-moves");
    expect(activityPracticeOf("puzzle")?.slug).toBe("puzzle");
    expect(activityPracticeOf("position_memory")?.slug).toBe("position-memory");
  });

  it("has nothing for Exp of no practice", () => {
    expect(activityPracticeOf("unknown")).toBeUndefined();
    expect(activityPracticeOf("move_sequence")).toBeUndefined();
  });
});

describe("activityChallengeOf", () => {
  it("names the challenge of a practice that has one", () => {
    expect(activityChallengeOf("legal_moves")).toBe("legal_moves");
    expect(activityChallengeOf("square_colors")).toBe("square_colors");
  });

  it("has nothing for practices without a challenge or Exp of no practice", () => {
    expect(activityChallengeOf("position_memory")).toBeUndefined();
    expect(activityChallengeOf("fen")).toBeUndefined();
    expect(activityChallengeOf("puzzle")).toBeUndefined();
    expect(activityChallengeOf("recall")).toBeUndefined();
    expect(activityChallengeOf("unknown")).toBeUndefined();
  });
});

const activity: ExpActivity = {
  daily: { "2026-11-29": 40, "2026-11-27": 25, "2026-11-01": 99 },
  dailyByModule: {
    "2026-11-29": { legal_moves: 30, unknown: 10 },
    "2026-11-27": { square_colors: 15, legal_moves: 10 },
    "2026-11-01": { fen: 99 },
  },
  // 23:30 UTC: still the 29th by the server's day, whatever the phone says.
  asOf: new Date("2026-11-29T23:30:00.000Z"),
};

describe("activityDays", () => {
  it("lists the seven UTC days up to asOf, oldest first, zero where empty", () => {
    expect(activityDays(activity)).toEqual([
      { day: "2026-11-23", exp: 0 },
      { day: "2026-11-24", exp: 0 },
      { day: "2026-11-25", exp: 0 },
      { day: "2026-11-26", exp: 0 },
      { day: "2026-11-27", exp: 25 },
      { day: "2026-11-28", exp: 0 },
      { day: "2026-11-29", exp: 40 },
    ]);
  });
});

describe("activityShares", () => {
  it("adds the modules of the days given, largest first", () => {
    expect(
      activityShares(
        activity,
        activityDays(activity).map((d) => d.day),
      ),
    ).toEqual([
      { module: "legal_moves", exp: 40 },
      { module: "square_colors", exp: 15 },
      { module: "unknown", exp: 10 },
    ]);
  });

  it("splits one day, ties in name order", () => {
    expect(
      activityShares(
        {
          ...activity,
          dailyByModule: { "2026-11-29": { route_planner: 5, fen: 5 } },
        },
        ["2026-11-29"],
      ),
    ).toEqual([
      { module: "fen", exp: 5 },
      { module: "route_planner", exp: 5 },
    ]);
  });

  it("is empty for a day without Exp", () => {
    expect(activityShares(activity, ["2026-11-28"])).toEqual([]);
  });
});
