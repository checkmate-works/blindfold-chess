import { describe, expect, it } from "vitest";

import { addDays, computeStreak, localDateIn } from "./streak";

describe("addDays", () => {
  it("crosses month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });
});

describe("localDateIn", () => {
  it("gives the calendar date in the named time zone", () => {
    const instant = new Date("2026-12-04T16:30:00Z");
    expect(localDateIn(instant, "Asia/Tokyo")).toBe("2026-12-05");
    expect(localDateIn(instant, "America/Los_Angeles")).toBe("2026-12-04");
    expect(localDateIn(instant, "UTC")).toBe("2026-12-04");
  });

  it("follows daylight saving time by zone name, not a fixed offset", () => {
    // New York moves from UTC-5 to UTC-4 on 2026-03-08. 04:30Z is 23:30 on the
    // 7th before the switch and 00:30 on the 9th after it; a fixed offset
    // would get one of the two wrong.
    expect(
      localDateIn(new Date("2026-03-08T04:30:00Z"), "America/New_York"),
    ).toBe("2026-03-07");
    expect(
      localDateIn(new Date("2026-03-09T04:30:00Z"), "America/New_York"),
    ).toBe("2026-03-09");
  });

  it("throws for a zone the runtime does not know", () => {
    expect(() => localDateIn(new Date(), "Mars/Olympus")).toThrow(RangeError);
  });
});

describe("computeStreak", () => {
  it("counts nothing when there is no record", () => {
    expect(computeStreak([], "2026-12-05")).toEqual({ current: 0, longest: 0 });
  });

  it("counts the run that ends today", () => {
    const days = ["2026-12-03", "2026-12-04", "2026-12-05"];
    expect(computeStreak(days, "2026-12-05")).toEqual({
      current: 3,
      longest: 3,
    });
  });

  it("keeps the streak alive while today has no record yet", () => {
    const days = ["2026-12-03", "2026-12-04"];
    expect(computeStreak(days, "2026-12-05")).toEqual({
      current: 2,
      longest: 2,
    });
  });

  it("breaks the streak once a whole day passes without a record", () => {
    const days = ["2026-12-02", "2026-12-03"];
    expect(computeStreak(days, "2026-12-05")).toEqual({
      current: 0,
      longest: 2,
    });
  });

  it("keeps the longest run after the streak breaks", () => {
    const days = [
      "2026-11-01",
      "2026-11-02",
      "2026-11-03",
      "2026-11-04",
      "2026-12-04",
      "2026-12-05",
    ];
    expect(computeStreak(days, "2026-12-05")).toEqual({
      current: 2,
      longest: 4,
    });
  });

  it("counts a day recorded ahead of today after a westward flight", () => {
    // Practised in Tokyo on the 4th and 5th, now in Honolulu where it is the 4th.
    const days = ["2026-12-04", "2026-12-05"];
    expect(computeStreak(days, "2026-12-04")).toEqual({
      current: 2,
      longest: 2,
    });
  });

  it("ignores duplicate days and their order", () => {
    const days = ["2026-12-05", "2026-12-04", "2026-12-05", "2026-12-04"];
    expect(computeStreak(days, "2026-12-05")).toEqual({
      current: 2,
      longest: 2,
    });
  });

  it("counts runs across a month boundary", () => {
    const days = ["2026-11-29", "2026-11-30", "2026-12-01"];
    expect(computeStreak(days, "2026-12-01")).toEqual({
      current: 3,
      longest: 3,
    });
  });
});
