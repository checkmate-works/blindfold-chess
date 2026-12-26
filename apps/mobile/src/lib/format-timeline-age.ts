import type { TFunction } from "i18next";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

/**
 * How long ago something happened, in the words and at the steps of the web's
 * timeline: "just now" for the first minute, then minutes, hours, days (up to
 * 30), months and years.
 *
 * The words are the dictionaries' own (`feed.age.*`), since Hermes has no
 * `Intl.RelativeTimeFormat`. A time slightly in the future, from a device
 * whose clock runs behind the server's, reads as "just now".
 */
export function formatTimelineAge(
  t: TFunction,
  iso: string,
  now: number = Date.now(),
): string {
  const age = now - new Date(iso).getTime();
  if (age < MINUTE) return t("feed.age.now");
  if (age < HOUR) {
    return t("feed.age.minutes", { count: Math.floor(age / MINUTE) });
  }
  if (age < DAY) return t("feed.age.hours", { count: Math.floor(age / HOUR) });
  if (age < MONTH) return t("feed.age.days", { count: Math.floor(age / DAY) });
  // Twelve months of 30 days end before the year does: the days between are
  // still "11 months", never "0 years".
  if (age < YEAR) {
    return t("feed.age.months", {
      count: Math.min(11, Math.floor(age / MONTH)),
    });
  }
  return t("feed.age.years", { count: Math.floor(age / YEAR) });
}
