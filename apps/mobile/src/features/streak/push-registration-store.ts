import AsyncStorage from "@react-native-async-storage/async-storage";

import { readStoredJson } from "../../lib/json-storage";
import { isPushRegistration, type PushRegistration } from "./push-plan";
import { unregisterPushToken } from "./streak-api";

const STORAGE_KEY = "streak-push-registration";

/** How long sign-out waits for the server to forget this device. */
const UNREGISTER_TIMEOUT_MS = 3_000;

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
 * Asks the server to forget this device before signing out, while the
 * session the request needs still exists. Never holds the sign-out up for
 * long or makes it fail: a token left behind sends nothing to the next
 * account, which takes the token over when it registers.
 */
export async function forgetPushRegistration(): Promise<void> {
  const stored = await readPushRegistration();
  if (!stored) return;
  await Promise.race([
    unregisterPushToken(stored.token).catch(() => null),
    new Promise((resolve) => setTimeout(resolve, UNREGISTER_TIMEOUT_MS)),
  ]);
  await clearPushRegistration();
}
