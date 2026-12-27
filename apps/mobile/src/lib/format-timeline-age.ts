import { relativeAge } from "@blindfold-chess/features/utils";
import type { TFunction } from "i18next";

const COUNTED_KEYS = {
  minute: "feed.age.minutes",
  hour: "feed.age.hours",
  day: "feed.age.days",
  month: "feed.age.months",
  year: "feed.age.years",
} as const;

/**
 * How long ago something happened, in the words and at the steps
 * (`relativeAge`) of the web's timeline.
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
  const age = relativeAge(now - new Date(iso).getTime());
  if (age.unit === "now") return t("feed.age.now");
  // feed.age.{minutes,hours,days,months,years}
  return t(COUNTED_KEYS[age.unit], { count: age.count });
}
