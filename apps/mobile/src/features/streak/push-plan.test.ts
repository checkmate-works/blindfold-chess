import { describe, expect, it } from "vitest";

import { isPushRegistration, planPushRefresh } from "./push-plan";

const STORED = {
  userId: "user-1",
  token: "ExponentPushToken[device]",
  locale: "ja" as const,
  timeZone: "Asia/Tokyo",
  registeredOn: "2026-12-05",
};

const NOW = {
  userId: "user-1",
  locale: "ja" as const,
  timeZone: "Asia/Tokyo",
  today: "2026-12-05",
};

describe("planPushRefresh", () => {
  it("refreshes nothing when the reminder was not turned on from this device", () => {
    expect(planPushRefresh(undefined, NOW)).toEqual({
      registerToken: false,
      resendReminder: false,
    });
  });

  it("leaves another account's registration alone", () => {
    expect(planPushRefresh(STORED, { ...NOW, userId: "user-2" })).toEqual({
      registerToken: false,
      resendReminder: false,
    });
  });

  it("refreshes nothing twice on the same day", () => {
    expect(planPushRefresh(STORED, NOW)).toEqual({
      registerToken: false,
      resendReminder: false,
    });
  });

  it("registers again on a new day", () => {
    expect(planPushRefresh(STORED, { ...NOW, today: "2026-12-06" })).toEqual({
      registerToken: true,
      resendReminder: false,
    });
  });

  it("registers again at once when the app's language changed", () => {
    expect(planPushRefresh(STORED, { ...NOW, locale: "en" })).toEqual({
      registerToken: true,
      resendReminder: false,
    });
  });

  it("saves the reminder again after the device moved to another zone", () => {
    expect(
      planPushRefresh(STORED, { ...NOW, timeZone: "America/New_York" }),
    ).toEqual({ registerToken: false, resendReminder: true });
  });

  it("keeps the saved zone when the device cannot name its own", () => {
    expect(planPushRefresh(STORED, { ...NOW, timeZone: null })).toEqual({
      registerToken: false,
      resendReminder: false,
    });
  });
});

describe("isPushRegistration", () => {
  it("accepts what this module stores, and nothing else", () => {
    expect(isPushRegistration(STORED)).toBe(true);
    expect(isPushRegistration({ ...STORED, timeZone: null })).toBe(true);
    expect(isPushRegistration({ ...STORED, token: undefined })).toBe(false);
    expect(isPushRegistration("x")).toBe(false);
  });
});
