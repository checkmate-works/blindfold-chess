import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import {
  currentTimeZone,
  localDateIn,
  type StreakSettings,
} from "@blindfold-chess/features/streak";

import { i18n, type Locale } from "../../i18n";
import { planPushRefresh } from "./push-plan";
import {
  clearPushRegistration,
  readPushRegistration,
  writePushRegistration,
} from "./push-registration-store";
import {
  fetchStreakSettings,
  registerPushToken,
  saveStreakSettings,
  unregisterPushToken,
} from "./streak-api";

function today(): string {
  return localDateIn(new Date(), currentTimeZone() ?? "UTC");
}

/**
 * The reminder is the only push the app receives and it is about the day
 * ahead, so while the app is open it is not shown: the member is already
 * here. Called once at startup.
 */
export function configureForegroundNotifications(): void {
  // The browser build (screens looked at on a computer) receives no pushes.
  if (Platform.OS === "web") return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: false,
      shouldShowList: false,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

/**
 * Asks the OS for permission to notify, only when the member has just turned
 * the reminder on: never at launch, so the question comes with its reason.
 */
async function ensurePermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/** This install's Expo push token, or null where there is none to get. */
async function expoPushToken(): Promise<string | null> {
  const projectId = (
    Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined
  )?.eas?.projectId;
  if (!projectId) return null;
  if (Platform.OS === "android") {
    // Android shows nothing without a channel; the reminder goes to the
    // default one, named for what it carries.
    await Notifications.setNotificationChannelAsync("default", {
      name: i18n.t("streak.reminderChannel"),
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch {
    return null;
  }
}

async function register(
  userId: string,
  token: string,
  timeZone: string | null,
) {
  const locale = i18n.language as Locale;
  const error = await registerPushToken({
    token,
    platform: Platform.OS === "ios" ? "ios" : "android",
    locale,
  });
  if (error !== null) return false;
  await writePushRegistration({
    userId,
    token,
    locale,
    timeZone,
    registeredOn: today(),
  });
  return true;
}

export type ReminderResult =
  | { ok: true; settings: StreakSettings }
  | {
      ok: false;
      /**
       * `permissionDenied`: notifications are off for the app in the OS.
       * `unavailable`: this install cannot get a push token (no project id,
       * a simulator without push). `failed`: the server did not take it.
       */
      reason: "permissionDenied" | "unavailable" | "failed";
    };

/**
 * Turns the reminder on at `time` (`HH:MM`) in the device's time zone: asks
 * for permission, registers this device for pushes, then saves the reminder.
 * The reminder is saved only once a device can receive it.
 */
export async function enableReminder(
  userId: string,
  time: string,
): Promise<ReminderResult> {
  if (Platform.OS === "web") return { ok: false, reason: "unavailable" };
  if (!(await ensurePermission().catch(() => false))) {
    return { ok: false, reason: "permissionDenied" };
  }
  const token = await expoPushToken();
  if (!token) return { ok: false, reason: "unavailable" };
  const timeZone = currentTimeZone();
  if (!(await register(userId, token, timeZone))) {
    return { ok: false, reason: "failed" };
  }
  const saved = await saveStreakSettings({
    reminder: { enabled: true, time, timeZone: timeZone ?? "UTC" },
  });
  if ("error" in saved) return { ok: false, reason: "failed" };
  return { ok: true, settings: saved };
}

/**
 * Turns the reminder off, for every device of the member (the setting is
 * the account's), and forgets this device's token on the server.
 */
export async function disableReminder(): Promise<ReminderResult> {
  const saved = await saveStreakSettings({ reminder: { enabled: false } });
  if ("error" in saved) return { ok: false, reason: "failed" };
  const stored = await readPushRegistration();
  if (stored) void unregisterPushToken(stored.token);
  await clearPushRegistration();
  return { ok: true, settings: saved };
}

/**
 * Refreshes this device's registration on launch and on return to the app
 * (see `planPushRefresh` for when). Silent: a failure is retried on the next
 * return.
 */
export async function refreshPushRegistration(userId: string): Promise<void> {
  if (Platform.OS === "web") return;
  const stored = await readPushRegistration();
  const timeZone = currentTimeZone();
  const plan = planPushRefresh(stored, {
    userId,
    locale: i18n.language as Locale,
    timeZone,
    today: today(),
  });
  const restoring = !stored || stored.userId !== userId;
  if (!restoring && !plan.registerToken && !plan.resendReminder) return;

  if (restoring || plan.resendReminder) {
    // The reminder is the account's, so another device may have turned it
    // off or changed its time since: read it before saving it again.
    const settings = await fetchStreakSettings();
    if ("error" in settings) return;
    if (!settings.reminderEnabled || !settings.reminderTime) {
      await clearPushRegistration();
      return;
    }
    if (timeZone) {
      const saved = await saveStreakSettings({
        reminder: { enabled: true, time: settings.reminderTime, timeZone },
      });
      if ("error" in saved) return;
    }
  }
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) return;
  const token = await expoPushToken();
  if (token) await register(userId, token, timeZone);
}
