import type { TFunction } from "i18next";

import { formatLocalDate } from "./format-local-date";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** From this age on, the date says more than a count of days. */
const DATE_FROM = 7 * DAY;

/**
 * How long ago something happened, as short as a timeline's head needs it
 * ("9m", "3h", "2d"), and the date from a week on, without the year while it
 * is this year's.
 *
 * The units are the dictionaries' own (`feed.age.*`), since Hermes has no
 * `Intl.RelativeTimeFormat`. A time slightly in the future, from a device
 * whose clock runs behind the server's, reads as "now".
 */
export function formatTimelineAge(
  t: TFunction,
  iso: string,
  language: string,
  now: number = Date.now(),
): string {
  const date = new Date(iso);
  const age = now - date.getTime();
  if (age < MINUTE) return t("feed.age.now");
  if (age < HOUR) return t("feed.age.minutes", { n: Math.floor(age / MINUTE) });
  if (age < DAY) return t("feed.age.hours", { n: Math.floor(age / HOUR) });
  if (age < DATE_FROM) return t("feed.age.days", { n: Math.floor(age / DAY) });
  if (date.getFullYear() !== new Date(now).getFullYear()) {
    return formatLocalDate(iso, language);
  }
  return date.toLocaleDateString(language, { month: "short", day: "numeric" });
}
