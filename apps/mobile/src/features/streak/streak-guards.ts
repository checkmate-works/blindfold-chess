import {
  STREAK_NOTE_MIN_DAYS,
  type StreakDisplay,
  type StreakSettings,
} from "@blindfold-chess/features/streak";

import { isRecord } from "../../auth/json-guards";

/** `{ current, longest }`, or null for a member who hid the streak. */
export function isStreakDisplay(v: unknown): v is StreakDisplay {
  return (
    v === null ||
    (isRecord(v) && Number.isInteger(v.current) && Number.isInteger(v.longest))
  );
}

export function isStreakSettings(v: unknown): v is StreakSettings {
  return (
    isRecord(v) &&
    typeof v.displayEnabled === "boolean" &&
    typeof v.reminderEnabled === "boolean" &&
    (v.reminderTime === null || typeof v.reminderTime === "string")
  );
}

/**
 * The days a result's streak note shows, or null for no note: the streak is
 * hidden, shorter than {@link STREAK_NOTE_MIN_DAYS}, or could not be read.
 * Nothing here ever reads as a warning: no "0 days", no "streak lost".
 */
export function streakNoteDays(
  result: { streak: StreakDisplay } | { error: unknown },
): number | null {
  if (!("streak" in result) || result.streak === null) return null;
  const { current } = result.streak;
  return current >= STREAK_NOTE_MIN_DAYS ? current : null;
}
