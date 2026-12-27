import type { TFunction } from "i18next";
import { expect, it } from "vitest";

import { formatTimelineAge } from "./format-timeline-age";

const t = ((key: string, values?: { count: number }) =>
  values ? `${key} ${values.count}` : key) as unknown as TFunction;
const NOW = new Date(2026, 11, 26, 12, 0, 0).getTime();
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

it.each([
  ["a clock behind the server's", -5 * SECOND, "feed.age.now"],
  ["under a minute", 59 * SECOND, "feed.age.now"],
  ["a minute", MINUTE, "feed.age.minutes 1"],
  ["under an hour", HOUR - SECOND, "feed.age.minutes 59"],
  ["an hour", HOUR, "feed.age.hours 1"],
  ["under a day", DAY - SECOND, "feed.age.hours 23"],
  ["a day", DAY, "feed.age.days 1"],
  ["under 30 days", 30 * DAY - SECOND, "feed.age.days 29"],
  ["30 days", 30 * DAY, "feed.age.months 1"],
  ["12 months of 30 days, short of a year", 360 * DAY, "feed.age.months 11"],
  ["under a year", 365 * DAY - SECOND, "feed.age.months 11"],
  ["a year", 365 * DAY, "feed.age.years 1"],
])("says %s", (_, age, expected) => {
  const iso = new Date(NOW - age).toISOString();
  expect(formatTimelineAge(t, iso, NOW)).toBe(expected);
});
