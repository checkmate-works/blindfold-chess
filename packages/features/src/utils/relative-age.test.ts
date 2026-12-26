import { expect, it } from "vitest";

import { relativeAge } from "./relative-age";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

it.each([
  ["a negative age", -5 * SECOND, { unit: "now" }],
  ["under a minute", 59 * SECOND, { unit: "now" }],
  ["a minute", MINUTE, { unit: "minute", count: 1 }],
  ["under an hour", HOUR - SECOND, { unit: "minute", count: 59 }],
  ["an hour", HOUR, { unit: "hour", count: 1 }],
  ["under a day", DAY - SECOND, { unit: "hour", count: 23 }],
  ["a day", DAY, { unit: "day", count: 1 }],
  ["under 30 days", 30 * DAY - SECOND, { unit: "day", count: 29 }],
  ["30 days", 30 * DAY, { unit: "month", count: 1 }],
  ["12 months, short of a year", 360 * DAY, { unit: "month", count: 11 }],
  ["under a year", 365 * DAY - SECOND, { unit: "month", count: 11 }],
  ["a year", 365 * DAY, { unit: "year", count: 1 }],
])("counts %s", (_, age, expected) => {
  expect(relativeAge(age)).toEqual(expected);
});
