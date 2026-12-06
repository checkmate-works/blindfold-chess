/**
 * What a member who never opened the streak settings gets.
 *
 * @design No row means these values
 *
 * A member's settings are stored only once they change one, so this object is
 * what everyone else gets, and changing a value here changes it for every
 * member who never made a choice. The database column defaults repeat these
 * values for the row that is created on the first change; a web test checks
 * that the two agree.
 *
 * - The streak is shown (`displayEnabled`), quietly: one line on the result
 *   screen and a small card, never a header badge or a broken-streak notice.
 * - Reminders are off (`reminderEnabled`) until the member turns them on, and
 *   the operating system's notification permission is asked for only then.
 */
export const STREAK_PREFERENCE_DEFAULTS = {
  displayEnabled: true,
  reminderEnabled: false,
} as const;

/**
 * The finest step a reminder time can be set in. The sending job runs on
 * this interval, so a finer time could not be honoured; the database CHECK on
 * `reminder_local_time` holds the same step.
 */
export const REMINDER_TIME_STEP_MINUTES = 15;

/** The streak length from which the result screen mentions it at all. */
export const STREAK_NOTE_MIN_DAYS = 2;

/**
 * Normalizes a reminder time to `HH:MM`, or returns null when `value` is not
 * a time of day on the {@link REMINDER_TIME_STEP_MINUTES} grid. Accepts the
 * `HH:MM:SS` form Postgres returns for a `time` column (seconds must be 0).
 */
export function parseReminderTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::00)?$/.exec(value);
  if (!match) return null;
  if (Number(match[2]) % REMINDER_TIME_STEP_MINUTES !== 0) return null;
  return `${match[1]}:${match[2]}`;
}

/** Every time a reminder can be set to, `00:00` first. */
export function reminderTimeOptions(): string[] {
  const options: string[] = [];
  for (
    let minutes = 0;
    minutes < 24 * 60;
    minutes += REMINDER_TIME_STEP_MINUTES
  ) {
    const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
    const mm = String(minutes % 60).padStart(2, "0");
    options.push(`${hh}:${mm}`);
  }
  return options;
}
