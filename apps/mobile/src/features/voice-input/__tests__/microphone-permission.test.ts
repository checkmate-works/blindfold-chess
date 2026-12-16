import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

type Plugin = string | [string, Record<string, unknown>?];

/**
 * The microphone permission is declared by two config plugins, and the one
 * that does not need it can take it away from the one that does.
 * `expo-image-picker` owns `NSMicrophoneUsageDescription` too (for video,
 * which the app never records): given `microphonePermission: false` it
 * deletes the key from Info.plist and blocks `RECORD_AUDIO` in the Android
 * manifest, whatever `expo-speech-recognition` asked for. iOS then kills
 * the app the moment the microphone key is tapped, and Android never shows
 * its prompt. So both plugins carry the same sentence, and it is
 * `expo-image-picker`'s that reaches the build.
 */
describe("the microphone permission in app.json", () => {
  const { plugins } = (
    JSON.parse(
      readFileSync(join(__dirname, "../../../../app.json"), "utf8"),
    ) as {
      expo: { plugins: Plugin[] };
    }
  ).expo;
  const options = (name: string) => {
    const plugin = plugins.find((p) => Array.isArray(p) && p[0] === name);
    return (Array.isArray(plugin) ? plugin[1] : undefined) ?? {};
  };

  it("is given to expo-image-picker in the words of expo-speech-recognition", () => {
    const sentence = options("expo-speech-recognition").microphonePermission;
    expect(typeof sentence).toBe("string");
    expect(options("expo-image-picker").microphonePermission).toBe(sentence);
  });
});
