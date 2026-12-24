import type {
  MobilePushTokenRegistration,
  MobileStreakSettingsUpdate,
} from "@blindfold-chess/features/mobile-api";
import type {
  StreakDisplay,
  StreakSettings,
} from "@blindfold-chess/features/streak";

import { callMobileApi, failureCodeOf } from "../../auth/api-client";
import { isRecord } from "../../auth/json-guards";
import {
  readMobileJson,
  requestMobileJson,
  type MobileReadFailure,
} from "../../auth/read-mobile-json";
import { isStreakDisplay, isStreakSettings } from "./streak-guards";

/**
 * The member's streak, counted on the server up to the day the device's
 * time zone is in (the API client sends it with every request).
 */
export async function fetchStreak(): Promise<
  { streak: StreakDisplay } | MobileReadFailure
> {
  const result = await readMobileJson("/streak");
  if ("error" in result) return { error: result.error };
  const streak = isRecord(result.body) ? result.body.streak : undefined;
  return isStreakDisplay(streak) ? { streak } : { error: "serverError" };
}

export async function fetchStreakSettings(): Promise<
  StreakSettings | MobileReadFailure
> {
  const result = await readMobileJson("/streak/settings");
  if ("error" in result) return { error: result.error };
  return isStreakSettings(result.body) ? result.body : { error: "serverError" };
}

/**
 * Saves the display switch, the reminder, or both, and returns the settings
 * as the server saved them, or why not: an `ApiFailure`, the server's code
 * (`invalid_time`, `invalid_time_zone`, …) or `serverError`.
 */
export async function saveStreakSettings(
  update: MobileStreakSettingsUpdate,
): Promise<StreakSettings | { error: string }> {
  const result = await requestMobileJson("/streak/settings", {
    method: "POST",
    body: update,
  });
  if ("error" in result) return result;
  return isStreakSettings(result.body) ? result.body : { error: "serverError" };
}

/** Registers this device for pushes. Returns null on success, or why not. */
export async function registerPushToken(
  registration: MobilePushTokenRegistration,
): Promise<string | null> {
  return failureCodeOf(
    await callMobileApi("/push-tokens", { method: "POST", body: registration }),
  );
}

/** Forgets this device for pushes. Returns null on success, or why not. */
export async function unregisterPushToken(
  token: string,
): Promise<string | null> {
  return failureCodeOf(
    await callMobileApi("/push-tokens", { method: "DELETE", body: { token } }),
  );
}
