const { withAppDelegate } = require("expo/config-plugins");

// iOS suppresses haptics and system sounds during audio input by default.
// The ready tap comes after recording starts, so opt in before React mounts.
// This preference does not activate the session or request microphone access.
module.exports = (config) =>
  withAppDelegate(config, (app) => {
    const delegate = app.modResults;
    const call =
      "try? AVAudioSession.sharedInstance().setAllowHapticsAndSystemSoundsDuringRecording(true)";
    const anchor = "let delegate = ReactNativeDelegate()";
    if (delegate.contents.includes(call)) return app;
    if (delegate.language !== "swift" || !delegate.contents.includes(anchor)) {
      throw new Error(
        "Cannot configure recording haptics in the iOS AppDelegate",
      );
    }
    delegate.contents =
      "import AVFAudio\n" +
      delegate.contents.replace(anchor, call + "\n    " + anchor);
    return app;
  });
