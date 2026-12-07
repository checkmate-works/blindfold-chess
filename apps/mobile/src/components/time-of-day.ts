/**
 * A time of day as the app stores it: 24-hour `HH:MM`, no seconds, no date
 * and no time zone. The platform pickers work in `Date`s, so these convert
 * at the picker's edge.
 */
export type TimeOfDay = string;

const TIME_OF_DAY = /^([01]\d|2[0-3]):([0-5]\d)$/;

function parse(value: TimeOfDay): { hours: number; minutes: number } {
  const match = TIME_OF_DAY.exec(value);
  if (!match) throw new Error(`Not an HH:MM time of day: ${value}`);
  return { hours: Number(match[1]), minutes: Number(match[2]) };
}

/** `value` on the day of `base`, in the device's time zone. */
export function timeOfDayToDate(value: TimeOfDay, base = new Date()): Date {
  const { hours, minutes } = parse(value);
  const date = new Date(base);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

/**
 * The time of day `date` shows in the device's time zone, rounded to the
 * nearest `stepMinutes`; a time that rounds up past 23:59 becomes 00:00.
 *
 * The pickers are asked for the same step, but iOS keeps it only in its
 * wheel style and Android's dialog lets a typed minute through for a moment
 * before snapping it, so the step is enforced here as well.
 */
export function dateToTimeOfDay(date: Date, stepMinutes = 1): TimeOfDay {
  const total = date.getHours() * 60 + date.getMinutes();
  const snapped = (Math.round(total / stepMinutes) * stepMinutes) % (24 * 60);
  const hh = String(Math.floor(snapped / 60)).padStart(2, "0");
  const mm = String(snapped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * `value` written the way the device writes times: `8:30 PM` on a 12-hour
 * clock, `20:30` on a 24-hour one, in `locale`'s words.
 */
export function formatTimeOfDay(
  value: TimeOfDay,
  locale: string,
  uses24HourClock: boolean,
): string {
  return new Intl.DateTimeFormat(locale, {
    hour: "numeric",
    minute: "2-digit",
    hour12: !uses24HourClock,
  }).format(timeOfDayToDate(value, new Date(2000, 0, 1)));
}
