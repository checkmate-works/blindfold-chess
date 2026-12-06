import AsyncStorage from "@react-native-async-storage/async-storage";

import { readStoredJson } from "../../lib/json-storage";
import { isPushRegistration, type PushRegistration } from "./push-plan";
import { unregisterPushToken } from "./streak-api";

const STORAGE_KEY = "streak-push-registration";

export async function readPushRegistration(): Promise<
  PushRegistration | undefined
> {
  const stored = await readStoredJson(STORAGE_KEY);
  return isPushRegistration(stored) ? stored : undefined;
}

export async function writePushRegistration(
  registration: PushRegistration,
): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(registration)).catch(
    () => undefined,
  );
}

/** Forgets this device's registration locally, e.g. after account deletion. */
export async function clearPushRegistration(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY).catch(() => undefined);
}

/**
 * Removes the server registration before discarding the session it needs.
 * On failure keep both the registration and the session so sign-out can be
 * retried. The API client bounds the request with its network timeout.
 */
export async function forgetPushRegistration(): Promise<void> {
  const stored = await readPushRegistration();
  if (!stored) return;
  const error = await unregisterPushToken(stored.token);
  if (error !== null)
    throw new Error("Could not unregister push notifications");
  await clearPushRegistration();
}
