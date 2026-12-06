import { describe, expect, it } from "vitest";

import {
  dateToTimeOfDay,
  formatTimeOfDay,
  timeOfDayToDate,
} from "./time-of-day";

describe("timeOfDayToDate", () => {
  it("sets the hours and minutes on the given day", () => {
    const date = timeOfDayToDate("20:45", new Date(2026, 11, 6, 9, 3, 12));
    expect([
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      date.getHours(),
      date.getMinutes(),
      date.getSeconds(),
    ]).toEqual([2026, 11, 6, 20, 45, 0]);
  });

  it("rejects a value that is not HH:MM", () => {
    expect(() => timeOfDayToDate("24:00")).toThrow();
    expect(() => timeOfDayToDate("8:00")).toThrow();
  });
});

describe("dateToTimeOfDay", () => {
  const at = (hours: number, minutes: number) =>
    new Date(2026, 11, 6, hours, minutes);

  it("writes the time as HH:MM", () => {
    expect(dateToTimeOfDay(at(7, 5))).toBe("07:05");
  });

  it("rounds to the nearest step", () => {
    expect(dateToTimeOfDay(at(20, 7), 15)).toBe("20:00");
    expect(dateToTimeOfDay(at(20, 8), 15)).toBe("20:15");
    expect(dateToTimeOfDay(at(20, 45), 15)).toBe("20:45");
  });

  it("wraps a time rounded past midnight to 00:00", () => {
    expect(dateToTimeOfDay(at(23, 53), 15)).toBe("00:00");
  });

  it("round-trips with timeOfDayToDate", () => {
    expect(dateToTimeOfDay(timeOfDayToDate("06:30"), 15)).toBe("06:30");
  });
});

describe("formatTimeOfDay", () => {
  it("follows the device's 12- or 24-hour clock", () => {
    expect(formatTimeOfDay("20:30", "en-US", false)).toMatch(/^8:30\sPM$/);
    expect(formatTimeOfDay("20:30", "en-US", true)).toBe("20:30");
    expect(formatTimeOfDay("08:05", "ja", true)).toBe("8:05");
  });
});
