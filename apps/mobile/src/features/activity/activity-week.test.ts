import { describe, expect, it } from "vitest";

import type { ExpActivity } from "./activity-api";
import {
  activityChallengeOf,
  activityDays,
  activityPracticeOf,
  activityRecordsPeriod,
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
  it("adds the modules of the days given", () => {
    expect(
      activityShares(
        activity,
        activityDays(activity).map((d) => d.day),
      ),
    ).toEqual([
      { module: "square_colors", exp: 15 },
      { module: "legal_moves", exp: 40 },
      { module: "unknown", exp: 10 },
    ]);
  });

  it("orders challenges, then other practices, then Other, easiest first whatever their Exp", () => {
    expect(
      activityShares(
        {
          ...activity,
          dailyByModule: {
            "2026-11-29": {
              unknown: 30,
              puzzle: 40,
              position_memory: 50,
              algebraic_notation: 1,
              route_planner: 10,
              legal_moves: 20,
              coordinate_quiz: 5,
              square_colors: 1,
            },
          },
        },
        ["2026-11-29"],
      ),
    ).toEqual([
      // 5kyu (in the practice tab's order), 4kyu, 3kyu.
      { module: "coordinate_quiz", exp: 5 },
      { module: "square_colors", exp: 1 },
      { module: "legal_moves", exp: 20 },
      { module: "route_planner", exp: 10 },
      // Mukyu, then 2kyu.
      { module: "algebraic_notation", exp: 1 },
      { module: "position_memory", exp: 50 },
      { module: "puzzle", exp: 40 },
      { module: "unknown", exp: 30 },
    ]);
  });

  it("puts a practice no rank asks for after the ranked ones of its group", () => {
    expect(
      activityShares(
        {
          ...activity,
          dailyByModule: { "2026-11-29": { fen: 5, puzzle: 5 } },
        },
        ["2026-11-29"],
      ),
    ).toEqual([
      { module: "puzzle", exp: 5 },
      { module: "fen", exp: 5 },
    ]);
  });

  it("adds Exp of every module the app has no practice for into one Other", () => {
    expect(
      activityShares(
        {
          ...activity,
          dailyByModule: {
            "2026-11-29": { move_sequence: 4, unknown: 6, fen: 1 },
          },
        },
        ["2026-11-29"],
      ),
    ).toEqual([
      { module: "fen", exp: 1 },
      { module: "unknown", exp: 10 },
    ]);
  });

  it("is empty for a day without Exp", () => {
    expect(activityShares(activity, ["2026-11-28"])).toEqual([]);
  });
});

describe("activityRecordsPeriod", () => {
  // Noon UTC on a Monday is Monday or Tuesday on any phone's clock, and the
  // Saturday before stays in the previous week, so these hold in every zone.
  const monday = new Date("2026-11-30T12:00:00.000Z");
  const week = [
    "2026-11-24",
    "2026-11-25",
    "2026-11-26",
    "2026-11-27",
    "2026-11-28",
    "2026-11-29",
    "2026-11-30",
  ];
  const lastSaturday: ExpActivity = {
    daily: { "2026-11-28": 15 },
    dailyByModule: { "2026-11-28": { square_colors: 15 } },
    asOf: monday,
  };
  const saturdayAndMonday: ExpActivity = {
    daily: { "2026-11-28": 15, "2026-11-30": 5 },
    dailyByModule: {
      "2026-11-28": { square_colors: 15 },
      "2026-11-30": { square_colors: 5 },
    },
    asOf: monday,
  };

  it("opens last week for Exp earned before this Monday", () => {
    expect(
      activityRecordsPeriod(lastSaturday, "square_colors", week, monday),
    ).toBe("lastWeek");
  });

  it("follows the module's newest day", () => {
    expect(
      activityRecordsPeriod(saturdayAndMonday, "square_colors", week, monday),
    ).toBe("thisWeek");
  });

  it("looks only at the days given, as for a tapped bar", () => {
    expect(
      activityRecordsPeriod(
        saturdayAndMonday,
        "square_colors",
        ["2026-11-28"],
        monday,
      ),
    ).toBe("lastWeek");
  });

  it("keeps today's Exp in this week before noon UTC", () => {
    const early = new Date("2026-11-30T01:00:00.000Z");
    const today: ExpActivity = {
      daily: { "2026-11-30": 5 },
      dailyByModule: { "2026-11-30": { legal_moves: 5 } },
      asOf: early,
    };
    expect(activityRecordsPeriod(today, "legal_moves", week, early)).toBe(
      "thisWeek",
    );
  });

  it("falls back to this week when the module earned nothing", () => {
    expect(
      activityRecordsPeriod(lastSaturday, "legal_moves", week, monday),
    ).toBe("thisWeek");
  });
});
