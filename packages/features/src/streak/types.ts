import type { StreakCounts } from "./streak";

/**
 * A member's streak as a screen shows it, or null when the member turned the
 * streak off in their settings (the screen then shows nothing about it).
 */
export type StreakDisplay = StreakCounts | null;

/** A member's streak settings, as the settings screens read and write them. */
export type StreakSettings = {
  displayEnabled: boolean;
  reminderEnabled: boolean;
  /** `HH:MM` on the reminder grid, or null when no time was ever chosen. */
  reminderTime: string | null;
};
