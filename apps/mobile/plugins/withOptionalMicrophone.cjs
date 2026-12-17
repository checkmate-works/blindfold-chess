const { withAndroidManifest } = require("expo/config-plugins");

// `expo-speech-recognition` adds the RECORD_AUDIO permission, and Google Play
// infers from that permission that the app requires a microphone. With that
// inference, Play 2.1.0 dropped 16 device models that have no microphone from
// the app's distribution. Voice input is only an alternative to the keypad, so
// the microphone is optional: the app plays fine without one. RECORD_AUDIO
// cannot be removed, because listening needs it, and an explicit
// `<uses-feature ... android:required="false"/>` is the only way to override
// Play's inference. `expo-speech-recognition`'s own plugin offers no such
// option, hence this plugin. On a device without a microphone the app shows
// the microphone dimmed, with the reason, instead of hiding the keypad
// alternative.
const MICROPHONE = "android.hardware.microphone";

/**
 * Declares the microphone feature as optional in an Android manifest object
 * (the `modResults` of `withAndroidManifest`). Idempotent: an existing
 * `uses-feature` entry for the microphone is corrected to `required="false"`
 * rather than duplicated.
 */
function declareMicrophoneOptional(androidManifest) {
  const manifest = androidManifest.manifest;
  const features = manifest["uses-feature"] ?? [];
  const existing = features.find(
    (feature) => feature.$?.["android:name"] === MICROPHONE,
  );
  if (existing) {
    existing.$["android:required"] = "false";
  } else {
    features.push({
      $: { "android:name": MICROPHONE, "android:required": "false" },
    });
  }
  manifest["uses-feature"] = features;
  return androidManifest;
}

module.exports = (config) =>
  withAndroidManifest(config, (app) => {
    declareMicrophoneOptional(app.modResults);
    return app;
  });
module.exports.declareMicrophoneOptional = declareMicrophoneOptional;
