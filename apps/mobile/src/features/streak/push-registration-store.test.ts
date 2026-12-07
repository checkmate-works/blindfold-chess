import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  forgetPushRegistration,
  readPushRegistration,
  writePushRegistration,
} from "./push-registration-store";
import { unregisterPushToken } from "./streak-api";
vi.mock("./streak-api", () => ({ unregisterPushToken: vi.fn() }));
const registration = {
  userId: "u1",
  token: "ExponentPushToken[device]",
  locale: "ja" as const,
  timeZone: "Asia/Tokyo",
  registeredOn: "2026-12-05",
};
beforeEach(async () => {
  await writePushRegistration(registration);
});
describe("unregister before sign-out", () => {
  it("keeps the registration on network failure and removes it after a successful retry", async () => {
    vi.mocked(unregisterPushToken)
      .mockResolvedValueOnce("offline")
      .mockResolvedValueOnce(null);
    await expect(forgetPushRegistration()).rejects.toThrow();
    expect(await readPushRegistration()).toEqual(registration);
    await forgetPushRegistration();
    expect(await readPushRegistration()).toBeUndefined();
  });
  it("retains the token on an unexpected failure", async () => {
    vi.mocked(unregisterPushToken).mockRejectedValueOnce(new Error("network"));
    await expect(forgetPushRegistration()).rejects.toThrow();
    expect(await readPushRegistration()).toEqual(registration);
  });
});
