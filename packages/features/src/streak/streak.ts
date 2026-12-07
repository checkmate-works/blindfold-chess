/**
 * Streak (連続練習日数) — how many days in a row a member has practised,
 * counted from the set of calendar days on which they practised at least once.
 *
 * @design The input is a set of days and today, nothing else
 *
 * The count depends only on which days have a record and on what "today" is
 * for the viewer. It takes no entitlement, purchase or grant as input, and
 * that is deliberate: the streak must never be something money can protect or
 * restore. A day off that does not break the streak, if one is ever added, is
 * a rule applied here to every member alike (for example a fixed number of
 * rest days per week), never a record that a purchase or a grant writes. A
 * change that needs a new parameter here to know what someone paid for is the
 * change this module exists to refuse; the web app's ESLint config also bars
 * the streak modules from importing billing, grants and ad-free code.
 *
 * @design Days are calendar dates in the member's own time zone
 *
 * A day is a `YYYY-MM-DD` string fixed when the practice was recorded, in the
 * time zone the member's device reported then. Later moves between time zones
 * do not rewrite past days. A member who flies west can therefore have a day
 * on record that is "tomorrow" in their current time zone (practice in Tokyo
 * on the 2nd, then open the app in Honolulu on the 1st); the current run
 * starts from that day rather than ignoring it.
 */

/** A calendar date, `YYYY-MM-DD`, belonging to no particular time zone. */
export type LocalDate = string;

export type StreakCounts = {
  /**
   * Days in the run that ends today, or yesterday when today has no record
   * yet: not having practised today does not break the streak until the day
   * is over. 0 when neither day has a record.
   */
  current: number;
  /** The longest run on record. Never less than `current`. */
  longest: number;
};

/** The date `days` after `date` (negative goes back). */
export function addDays(date: LocalDate, days: number): LocalDate {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

/**
 * The calendar date of `instant` in `timeZone` (an IANA name such as
 * `Asia/Tokyo`). Throws a `RangeError` for a name the runtime does not know.
 */
export function localDateIn(instant: Date, timeZone: string): LocalDate {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/**
 * Counts the current and the longest run of consecutive days in
 * `activeDates`, as seen on `today`.
 *
 * The current run is walked back from the latest of tomorrow, today and
 * yesterday that has a record. Tomorrow is included for the westward
 * traveller described in the module TSDoc; yesterday because the streak is
 * not broken until today is over.
 */
export function computeStreak(
  activeDates: Iterable<LocalDate>,
  today: LocalDate,
): StreakCounts {
  const days = new Set(activeDates);

  const start = [addDays(today, 1), today, addDays(today, -1)].find((day) =>
    days.has(day),
  );
  let current = 0;
  for (
    let day = start;
    day !== undefined && days.has(day);
    day = addDays(day, -1)
  ) {
    current += 1;
  }

  let longest = 0;
  for (const day of days) {
    if (days.has(addDays(day, -1))) continue; // not the first day of a run
    let length = 1;
    for (let next = addDays(day, 1); days.has(next); next = addDays(next, 1)) {
      length += 1;
    }
    longest = Math.max(longest, length);
  }

  return { current, longest: Math.max(longest, current) };
}
