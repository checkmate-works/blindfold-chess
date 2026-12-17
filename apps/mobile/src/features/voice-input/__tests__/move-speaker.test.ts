import { beforeEach, describe, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({ OS: "ios" }));
const native = vi.hoisted(() => ({
  setCategoryIOS: vi.fn(),
  setAudioSessionActiveIOS: vi.fn(),
}));
const speech = vi.hoisted(() => ({
  speak: vi.fn(),
  stop: vi.fn(() => Promise.resolve()),
}));

vi.mock("react-native", () => ({ Platform: platform }));
vi.mock("expo", () => ({ requireOptionalNativeModule: () => native }));
vi.mock("expo-speech", () => speech);

const { deviceMoveSpeaker } = await import("../move-speaker");

/**
 * The recognizer leaves the app's audio session set up for recording, and
 * a voice on a session of its own beside it was heard only some of the
 * time. So on iOS a move is read on the app's session, switched to
 * playback first.
 */
describe("deviceMoveSpeaker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platform.OS = "ios";
  });

  it("switches the app's audio session to playback before reading on iOS", () => {
    deviceMoveSpeaker.speak("ナイト f6", "ja-JP", () => {});

    expect(native.setCategoryIOS).toHaveBeenCalledWith({
      category: "playback",
      categoryOptions: ["duckOthers"],
      mode: "spokenAudio",
    });
    expect(native.setAudioSessionActiveIOS).toHaveBeenCalledWith(true);
    expect(native.setCategoryIOS.mock.invocationCallOrder[0]).toBeLessThan(
      speech.speak.mock.invocationCallOrder[0],
    );
    expect(speech.speak).toHaveBeenCalledWith(
      "ナイト f6",
      expect.objectContaining({
        language: "ja-JP",
        useApplicationAudioSession: true,
      }),
    );
  });

  it("gives the Android voice the language without its region", () => {
    platform.OS = "android";

    deviceMoveSpeaker.speak("knight c6", "en-US", () => {});

    expect(speech.speak).toHaveBeenCalledWith(
      "knight c6",
      expect.objectContaining({ language: "en" }),
    );
  });

  it("leaves the audio session alone on Android", () => {
    platform.OS = "android";

    deviceMoveSpeaker.speak("knight f6", "en-US", () => {});

    expect(native.setCategoryIOS).not.toHaveBeenCalled();
    expect(native.setAudioSessionActiveIOS).not.toHaveBeenCalled();
    expect(speech.speak).toHaveBeenCalledWith(
      "knight f6",
      expect.objectContaining({ useApplicationAudioSession: false }),
    );
  });

  it("reads on a session of the voice's own when the switch fails", () => {
    native.setCategoryIOS.mockImplementationOnce(() => {
      throw new Error("session busy");
    });

    deviceMoveSpeaker.speak("ナイト f6", "ja-JP", () => {});

    expect(speech.speak).toHaveBeenCalledWith(
      "ナイト f6",
      expect.objectContaining({ useApplicationAudioSession: false }),
    );
  });

  it("calls onEnd once, however the voice ends", () => {
    const onEnd = vi.fn();
    deviceMoveSpeaker.speak("ナイト f6", "ja-JP", onEnd);
    const options = speech.speak.mock.calls[0]?.[1] as {
      onDone: () => void;
      onStopped: () => void;
    };

    options.onDone();
    options.onStopped();

    expect(onEnd).toHaveBeenCalledOnce();
  });
});
