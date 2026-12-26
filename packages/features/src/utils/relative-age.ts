const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

/** An age in whole units of the one unit it is said in. */
export type RelativeAge =
  | { readonly unit: "now" }
  | {
      readonly unit: "minute" | "hour" | "day" | "month" | "year";
      /** At least 1. */
      readonly count: number;
    };

/**
 * The steps in which web and mobile say how long ago something happened:
 * "now" for the first minute, then minutes, hours, days (up to 30), months of
 * 30 days and years of 365. Each app puts the answer into its own words.
 *
 * An age below zero, from a clock behind the one that wrote the time, is "now".
 */
export function relativeAge(ageMs: number): RelativeAge {
  if (ageMs < MINUTE) return { unit: "now" };
  if (ageMs < HOUR) {
    return { unit: "minute", count: Math.floor(ageMs / MINUTE) };
  }
  if (ageMs < DAY) return { unit: "hour", count: Math.floor(ageMs / HOUR) };
  if (ageMs < MONTH) return { unit: "day", count: Math.floor(ageMs / DAY) };
  // Twelve months of 30 days end before the year does: the days between are
  // still "11 months", never "0 years".
  if (ageMs < YEAR) {
    return { unit: "month", count: Math.min(11, Math.floor(ageMs / MONTH)) };
  }
  return { unit: "year", count: Math.floor(ageMs / YEAR) };
}
