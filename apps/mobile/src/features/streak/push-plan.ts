import type { Locale } from "@blindfold-chess/types";

/**
 * What this device remembers about the reminder it turned on: the push token
 * it registered, for whom, in which language and zone, and when. Kept only
 * while the reminder is on from this device; the server decides whether a
 * push is sent, this decides when the registration needs refreshing.
 */
export type PushRegistration = {
  userId: string;
  token: string;
  locale: Locale;
  /** The device's zone when the reminder was last saved. */
  timeZone: string | null;
  /** The device's local date of the last registration, `YYYY-MM-DD`. */
  registeredOn: string;
};

export function isPushRegistration(v: unknown): v is PushRegistration {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.userId === "string" &&
    typeof r.token === "string" &&
    typeof r.locale === "string" &&
    (r.timeZone === null || typeof r.timeZone === "string") &&
    typeof r.registeredOn === "string"
  );
}

export type PushRefreshPlan = {
  /** Register the token again: a new day, or a new app language. */
  registerToken: boolean;
  /** Save the reminder again in the device's new time zone. */
  resendReminder: boolean;
};

const NOTHING: PushRefreshPlan = {
  registerToken: false,
  resendReminder: false,
};

/**
 * What a launch or a return to the app should refresh for the reminder.
 *
 * - The token is registered again at most once a day, which keeps the
 *   server's `last_seen_at` fresh (tokens unseen for 90 days are dropped),
 *   and at once when the app's language changed, since the push is written
 *   in the language registered with the token.
 * - The reminder is saved again when the device is in a different time zone
 *   from the one it was saved in: the server reads the chosen time in the
 *   saved zone, so after travel it would arrive at the wrong hour.
 *
 * Nothing is refreshed for a registration another account made on this
 * device: it is that account's, and signing out removes it.
 */
export function planPushRefresh(
  stored: PushRegistration | undefined,
  now: {
    userId: string;
    locale: Locale;
    timeZone: string | null;
    today: string;
  },
): PushRefreshPlan {
  if (!stored || stored.userId !== now.userId) return NOTHING;
  return {
    registerToken:
      stored.registeredOn !== now.today || stored.locale !== now.locale,
    resendReminder: now.timeZone !== null && stored.timeZone !== now.timeZone,
  };
}
