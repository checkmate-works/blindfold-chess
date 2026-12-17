import { readFileSync } from "fs";
import { join } from "path";
import { createRequire } from "module";
import { describe, expect, it } from "vitest";

type Feature = { $: Record<string, string> };
type Manifest = { manifest: { "uses-feature"?: Feature[] } };

const { declareMicrophoneOptional } = createRequire(import.meta.url)(
  "../../../../plugins/withOptionalMicrophone.cjs",
) as { declareMicrophoneOptional: (m: Manifest) => Manifest };

const microphones = (m: Manifest) =>
  (m.manifest["uses-feature"] ?? []).filter(
    (f) => f.$["android:name"] === "android.hardware.microphone",
  );

/**
 * RECORD_AUDIO makes Google Play infer a required microphone, which dropped
 * 16 microphone-less devices from distribution. Voice input only replaces
 * the keypad, so the manifest says the microphone is optional.
 */
describe("the microphone feature in the Android manifest", () => {
  it("is added as not required", () => {
    const result = declareMicrophoneOptional({ manifest: {} });
    expect(microphones(result)).toEqual([
      {
        $: {
          "android:name": "android.hardware.microphone",
          "android:required": "false",
        },
      },
    ]);
  });

  it("stays a single entry when the plugin runs twice", () => {
    const once = declareMicrophoneOptional({ manifest: {} });
    expect(microphones(declareMicrophoneOptional(once))).toHaveLength(1);
  });

  it("turns an existing required microphone into an optional one", () => {
    const result = declareMicrophoneOptional({
      manifest: {
        "uses-feature": [
          {
            $: {
              "android:name": "android.hardware.microphone",
              "android:required": "true",
            },
          },
          { $: { "android:name": "android.hardware.camera" } },
        ],
      },
    });
    expect(microphones(result)).toHaveLength(1);
    expect(microphones(result)[0].$["android:required"]).toBe("false");
    expect(result.manifest["uses-feature"]).toHaveLength(2);
  });

  it("is applied by the plugins listed in app.json", () => {
    const { plugins } = (
      JSON.parse(
        readFileSync(join(__dirname, "../../../../app.json"), "utf8"),
      ) as { expo: { plugins: unknown[] } }
    ).expo;
    expect(plugins).toContain("./plugins/withOptionalMicrophone.cjs");
  });
});
