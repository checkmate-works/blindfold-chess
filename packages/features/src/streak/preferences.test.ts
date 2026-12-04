import { describe, expect, it } from "vitest";

import {
  REMINDER_TIME_STEP_MINUTES,
  parseReminderTime,
  reminderTimeOptions,
} from "./preferences";

describe("parseReminderTime", () => {
  it("accepts a time on the step grid, with or without seconds", () => {
    expect(parseReminderTime("07:00")).toBe("07:00");
    expect(parseReminderTime("21:45:00")).toBe("21:45");
    expect(parseReminderTime("00:15")).toBe("00:15");
  });

  it("rejects a time off the step grid", () => {
    expect(parseReminderTime("07:10")).toBeNull();
    expect(parseReminderTime("07:15:30")).toBeNull();
  });

  it("rejects anything that is not a time of day", () => {
    expect(parseReminderTime("24:00")).toBeNull();
    expect(parseReminderTime("7:00")).toBeNull();
    expect(parseReminderTime("")).toBeNull();
    expect(parseReminderTime(null)).toBeNull();
    expect(parseReminderTime(700)).toBeNull();
  });
});

describe("reminderTimeOptions", () => {
  it("lists every step of the day once, each one accepted by the parser", () => {
    const options = reminderTimeOptions();
    expect(options).toHaveLength((24 * 60) / REMINDER_TIME_STEP_MINUTES);
    expect(options[0]).toBe("00:00");
    expect(options.at(-1)).toBe("23:45");
    expect(
      options.every((option) => parseReminderTime(option) === option),
    ).toBe(true);
  });
});
