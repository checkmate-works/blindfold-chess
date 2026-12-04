import { describe, expect, it } from "vitest";

import {
  isStreakDisplay,
  isStreakSettings,
  streakNoteDays,
} from "./streak-guards";

describe("isStreakDisplay", () => {
  it("accepts the counts, and null for a hidden streak", () => {
    expect(isStreakDisplay({ current: 3, longest: 9 })).toBe(true);
    expect(isStreakDisplay(null)).toBe(true);
  });

  it("refuses anything else", () => {
    expect(isStreakDisplay(undefined)).toBe(false);
    expect(isStreakDisplay({ current: "3", longest: 9 })).toBe(false);
    expect(isStreakDisplay({ current: 1.5, longest: 9 })).toBe(false);
    expect(isStreakDisplay({ current: 3 })).toBe(false);
  });
});

describe("isStreakSettings", () => {
  it("accepts the settings, with or without a reminder time", () => {
    expect(
      isStreakSettings({
        displayEnabled: true,
        reminderEnabled: false,
        reminderTime: null,
      }),
    ).toBe(true);
    expect(
      isStreakSettings({
        displayEnabled: false,
        reminderEnabled: true,
        reminderTime: "20:00",
      }),
    ).toBe(true);
  });

  it("refuses a body missing a field", () => {
    expect(
      isStreakSettings({ displayEnabled: true, reminderEnabled: false }),
    ).toBe(false);
    expect(isStreakSettings(null)).toBe(false);
  });
});

describe("streakNoteDays", () => {
  it("names the run from two days up", () => {
    expect(streakNoteDays({ streak: { current: 2, longest: 2 } })).toBe(2);
    expect(streakNoteDays({ streak: { current: 30, longest: 41 } })).toBe(30);
  });

  it("says nothing below two days, for a hidden streak, or on a failure", () => {
    expect(streakNoteDays({ streak: { current: 1, longest: 9 } })).toBeNull();
    expect(streakNoteDays({ streak: { current: 0, longest: 9 } })).toBeNull();
    expect(streakNoteDays({ streak: null })).toBeNull();
    expect(streakNoteDays({ error: "offline" })).toBeNull();
  });
});
