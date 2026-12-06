import { beforeEach, describe, expect, it, vi } from "vitest";
import { refreshPushRegistration } from "./reminder";
import { readPushRegistration } from "./push-registration-store";
import {
  fetchStreakSettings,
  registerPushToken,
  saveStreakSettings,
} from "./streak-api";
import * as Notifications from "expo-notifications";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { eas: { projectId: "project" } } } },
}));
vi.mock("expo-notifications", () => ({
  getPermissionsAsync: vi.fn(),
  requestPermissionsAsync: vi.fn(),
  getExpoPushTokenAsync: vi.fn(),
}));
vi.mock("../../i18n", () => ({
  i18n: { language: "ja", t: (key: string) => key },
}));
vi.mock("./streak-api", () => ({
  fetchStreakSettings: vi.fn(),
  registerPushToken: vi.fn(),
  saveStreakSettings: vi.fn(),
  unregisterPushToken: vi.fn(),
}));

const settings = {
  displayEnabled: true,
  reminderEnabled: true,
  reminderTime: "20:00",
};
beforeEach(() => {
  vi.mocked(fetchStreakSettings).mockResolvedValue(settings);
  vi.mocked(saveStreakSettings).mockResolvedValue(settings);
  vi.mocked(registerPushToken).mockResolvedValue(null);
  vi.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
    granted: true,
  } as never);
  vi.mocked(Notifications.getExpoPushTokenAsync).mockResolvedValue({
    data: "ExponentPushToken[device]",
    type: "expo",
  });
});

describe("registration recovery after signing back in", () => {
  it("restores the device when the account reminder and OS permission are on", async () => {
    await refreshPushRegistration("user-1");
    expect(registerPushToken).toHaveBeenCalledOnce();
    expect(await readPushRegistration()).toMatchObject({
      userId: "user-1",
      token: "ExponentPushToken[device]",
    });
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });
  it("does not register when the account reminder is off", async () => {
    vi.mocked(fetchStreakSettings).mockResolvedValue({
      ...settings,
      reminderEnabled: false,
    });
    await refreshPushRegistration("user-1");
    expect(registerPushToken).not.toHaveBeenCalled();
  });
  it("does not request OS permission during recovery", async () => {
    vi.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
      granted: false,
    } as never);
    await refreshPushRegistration("user-1");
    expect(registerPushToken).not.toHaveBeenCalled();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });
  it("retries after an offline settings read", async () => {
    vi.mocked(fetchStreakSettings).mockResolvedValueOnce({ error: "offline" });
    await refreshPushRegistration("user-1");
    expect(registerPushToken).not.toHaveBeenCalled();
    await refreshPushRegistration("user-1");
    expect(registerPushToken).toHaveBeenCalledOnce();
  });
});
