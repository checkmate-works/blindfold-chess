import { act, renderHook } from "@testing-library/react";
import type { TFunction } from "i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { voiceUnavailableMessage } from "./voice-unavailable-message";

const platform = vi.hoisted(() => ({
  OS: "ios" as string,
  Version: 17 as number | string,
}));
const modules = vi.hoisted(() => ({
  speech: null as null | { supportsOnDeviceRecognition: () => boolean },
  device: null as null | {
    hasPlatformFeatureAsync?: (feature: string) => Promise<boolean>;
  },
}));

vi.mock("react-native", () => ({ Platform: platform }));
vi.mock("expo", () => ({
  requireOptionalNativeModule: (name: string) =>
    name === "ExpoSpeechRecognition"
      ? modules.speech
      : name === "ExpoDevice"
        ? modules.device
        : null,
}));

/** A fresh app start: the recognizer and every answer read again. */
async function load() {
  vi.resetModules();
  const availability = await import("./voice-availability");
  availability.resetVoiceAvailabilityForTests();
  return availability;
}

async function render() {
  const availability = await load();
  const hook = renderHook(() => availability.useVoiceAvailability());
  // Lets the microphone check answer.
  await act(async () => {});
  return { ...availability, ...hook };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  platform.OS = "ios";
  platform.Version = 17;
  modules.speech = { supportsOnDeviceRecognition: () => true };
  modules.device = { hasPlatformFeatureAsync: async () => true };
});

describe("useVoiceAvailability", () => {
  it("is available where the speech module is present on iOS", async () => {
    const { result } = await render();
    expect(result.current).toEqual({ kind: "available" });
  });

  it("offers no microphone at all in a build without the speech module", async () => {
    modules.speech = null;
    const { result } = await render();
    expect(result.current).toEqual({ kind: "absent" });
  });

  it("offers no microphone on a platform other than iOS and Android", async () => {
    platform.OS = "web";
    const { result } = await render();
    expect(result.current).toEqual({ kind: "absent" });
  });

  it("says Android 12 and earlier are too old, for good", async () => {
    platform.OS = "android";
    platform.Version = 32;
    modules.device = { hasPlatformFeatureAsync: async () => false };
    const { result } = await render();
    expect(result.current).toEqual({
      kind: "unavailable",
      reason: "os-too-old",
      retryable: false,
    });
  });

  it("keeps the recognizer away from Android 12 and earlier while showing why", async () => {
    platform.OS = "android";
    platform.Version = 32;
    await load();
    const { getSpeechRecognizer, voiceSupport } =
      await import("./speech-recognizer");
    expect(voiceSupport()).toBe("os-too-old");
    expect(getSpeechRecognizer()).toBeNull();
  });

  it("says an Android device without a microphone has none, before anything is pressed", async () => {
    platform.OS = "android";
    platform.Version = 34;
    const asked = vi.fn(async () => false);
    modules.device = { hasPlatformFeatureAsync: asked };
    const { result } = await render();
    expect(asked).toHaveBeenCalledWith("android.hardware.microphone");
    expect(result.current).toEqual({
      kind: "unavailable",
      reason: "no-microphone",
      retryable: false,
    });
  });

  it("counts the microphone as there until the device answers, then follows the answer", async () => {
    platform.OS = "android";
    platform.Version = 34;
    const answer = deferred<boolean>();
    modules.device = { hasPlatformFeatureAsync: () => answer.promise };
    const { result } = await render();
    expect(result.current).toEqual({ kind: "available" });

    await act(async () => answer.resolve(false));
    expect(result.current).toMatchObject({ reason: "no-microphone" });
  });

  it("counts the microphone as there when the check fails", async () => {
    platform.OS = "android";
    platform.Version = 34;
    modules.device = {
      hasPlatformFeatureAsync: () => Promise.reject(new Error("no")),
    };
    const { result } = await render();
    expect(result.current).toEqual({ kind: "available" });
  });

  it("counts the microphone as there in a build without expo-device", async () => {
    platform.OS = "android";
    platform.Version = 34;
    modules.device = null;
    const { result } = await render();
    expect(result.current).toEqual({ kind: "available" });
  });

  it("counts the microphone as there when expo-device lacks the check", async () => {
    platform.OS = "android";
    platform.Version = 34;
    modules.device = {};
    const { result } = await render();
    expect(result.current).toEqual({ kind: "available" });
  });

  it("does not ask iOS about a microphone", async () => {
    const asked = vi.fn(async () => false);
    modules.device = { hasPlatformFeatureAsync: asked };
    const { result } = await render();
    expect(asked).not.toHaveBeenCalled();
    expect(result.current).toEqual({ kind: "available" });
  });

  it("says no-microphone before no on-device recognition", async () => {
    platform.OS = "android";
    platform.Version = 34;
    modules.speech = { supportsOnDeviceRecognition: () => false };
    modules.device = { hasPlatformFeatureAsync: async () => false };
    const { result } = await render();
    expect(result.current).toMatchObject({ reason: "no-microphone" });
  });

  it("says an Android device without on-device recognition cannot recognize, for good", async () => {
    platform.OS = "android";
    platform.Version = 34;
    modules.speech = { supportsOnDeviceRecognition: () => false };
    const { result } = await render();
    expect(result.current).toEqual({
      kind: "unavailable",
      reason: "no-recognition",
      retryable: false,
    });
  });

  it("counts on-device recognition as there when Android cannot be asked", async () => {
    platform.OS = "android";
    platform.Version = 34;
    modules.speech = {
      supportsOnDeviceRecognition: () => {
        throw new Error("no");
      },
    };
    const { result } = await render();
    expect(result.current).toEqual({ kind: "available" });
  });

  it("ignores iOS's on-device answer, which is about the device's locale, not the app's language", async () => {
    modules.speech = { supportsOnDeviceRecognition: () => false };
    const { result } = await render();
    expect(result.current).toEqual({ kind: "available" });
  });

  it("learns from a refused session that recognition is unavailable, retryably", async () => {
    const { result, reportVoiceUnavailable } = await render();
    act(() => reportVoiceUnavailable());
    expect(result.current).toEqual({
      kind: "unavailable",
      reason: "no-recognition",
      retryable: true,
    });
  });

  it("is available again after a retry forgets what was learned", async () => {
    const { result, reportVoiceUnavailable, retryVoice } = await render();
    act(() => reportVoiceUnavailable());
    act(() => retryVoice());
    expect(result.current).toEqual({ kind: "available" });
  });

  it("forgets what was learned when the app starts again", async () => {
    const first = await render();
    act(() => first.reportVoiceUnavailable());
    first.unmount();
    const { result } = await render();
    expect(result.current).toEqual({ kind: "available" });
  });

  it("keeps a final reason over a learned one", async () => {
    platform.OS = "android";
    platform.Version = 34;
    modules.speech = { supportsOnDeviceRecognition: () => false };
    const { result, reportVoiceUnavailable } = await render();
    act(() => reportVoiceUnavailable());
    expect(result.current).toMatchObject({ retryable: false });
  });

  it("returns the same object for the same state", async () => {
    const { result, rerender, reportVoiceUnavailable, retryVoice } =
      await render();
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
    act(() => reportVoiceUnavailable());
    const learned = result.current;
    rerender();
    expect(result.current).toBe(learned);
    act(() => retryVoice());
    expect(result.current).toBe(first);
  });
});

describe("voiceUnavailableMessage", () => {
  const t = ((key: string) => key) as unknown as TFunction;

  it.each([
    ["no-microphone", false, "android", "voiceInput.unavailable.noMicrophone"],
    ["os-too-old", false, "android", "voiceInput.unavailable.osTooOld"],
    [
      "no-recognition",
      false,
      "android",
      "voiceInput.unavailable.noRecognition",
    ],
    ["no-recognition", true, "ios", "voiceInput.unavailable.noRecognitionIos"],
    [
      "no-recognition",
      true,
      "android",
      "voiceInput.unavailable.noRecognitionRetry",
    ],
  ] as const)(
    "explains %s (retryable %s) on %s with %s",
    (reason, retryable, os, key) => {
      expect(voiceUnavailableMessage(t, reason, retryable, os)).toBe(key);
    },
  );
});
