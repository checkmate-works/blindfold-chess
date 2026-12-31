import { describe, expect, it } from "vitest";

import appJson from "../../../../app.json";

/**
 * Without this permission `expo-sensors` samples the accelerometer about
 * every 200 ms on Android 12 and later, whatever interval is asked for, and
 * the shake detector never has enough samples to find a shake.
 */
describe("the shake gesture's sampling rate on Android", () => {
  it("is allowed by HIGH_SAMPLING_RATE_SENSORS in app.json", () => {
    const { permissions, blockedPermissions } = appJson.expo.android;
    const name = "android.permission.HIGH_SAMPLING_RATE_SENSORS";
    expect(permissions).toContain(name);
    expect(blockedPermissions).not.toContain(name);
  });
});
