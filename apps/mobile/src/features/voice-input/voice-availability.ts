/**
 * Voice Availability (音声入力の可否): whether spoken input can be used on
 * this device, and if not, why.
 *
 * @description
 * Where it cannot, the move input dock still shows the microphone, dimmed
 * and pressable, and pressing it says why (`MoveInputDock`). Hiding it left the
 * player with no place to learn that voice input exists and what stops it.
 *
 * Checked in this order, the first that applies deciding:
 *
 * 1. The build has no speech module (`voiceSupport` is `absent`): `absent`,
 *    no microphone at all.
 * 2. Android 12 or earlier: `os-too-old`.
 * 3. Android without a microphone: `no-microphone`. This is known before
 *    anything is pressed, from `PackageManager.hasSystemFeature
 *    ("android.hardware.microphone")`, which `expo-device` exposes as
 *    `hasPlatformFeatureAsync` (`DeviceModule.kt` of 58.0.5);
 *    `expo-speech-recognition` 58.2 has no such call. The alternatives were
 *    a native module of our own, which would mean keeping Kotlin and
 *    autolinking for that one line, and dimming the microphone only after a
 *    first try failed. A device without a microphone is expected to fail
 *    with `audio-capture` (`SpeechRecognizer.ERROR_AUDIO`), which cannot be
 *    told from a microphone taken by a phone call, and only after the
 *    permission prompt had been shown for nothing.
 * 4. The device has no on-device recognizer at all
 *    (`SpeechRecognizer.supportsOnDeviceRecognition`, Android 13+ only):
 *    `no-recognition`, not retryable.
 * 5. A listening session ended `unavailable` since the app started
 *    (`reportVoiceUnavailable`): `no-recognition`, retryable. On iOS this is
 *    the only way to know: its own `supportsOnDeviceRecognition` looks at
 *    the device's default locale, not the app's language, so the language
 *    missing an on-device model, or Siri and Dictation both off, only shows
 *    when listening is refused.
 *
 * Otherwise `available`.
 */
import { useSyncExternalStore } from "react";
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

import { createListeners } from "../../lib/listeners";
import { getSpeechRecognizer, voiceSupport } from "./speech-recognizer";

/**
 * Why spoken input cannot be used, in the units of what the player can do
 * about it:
 *
 * - `no-microphone`: the device has none (Android). Nothing to do.
 * - `os-too-old`: Android 12 or earlier, which cannot promise that the
 *   audio stays on the device. Only an OS update helps.
 * - `no-recognition`: there is no on-device recognition, for this language
 *   or at all, or Siri and Dictation are both off (iOS). Retryable when it
 *   was learned by listening, since the player may switch one of them on.
 */
export type VoiceUnavailableReason =
  "no-microphone" | "os-too-old" | "no-recognition";

/**
 * Whether the AI game offers spoken input.
 *
 * - `absent`: this build has no speech module (Expo Go, the browser
 *   preview). That is a matter of the build, not of the player's device,
 *   so there is no reason to show them and no microphone is shown at all.
 * - `available`: the microphone works as usual.
 * - `unavailable`: the microphone is shown dimmed and explains `reason`.
 *   `retryable` is whether trying again could succeed without restarting
 *   the app.
 */
export type VoiceAvailability =
  | { kind: "absent" }
  | { kind: "available" }
  | { kind: "unavailable"; reason: VoiceUnavailableReason; retryable: boolean };

// One object per state, so the same state is always the same reference:
// `useSyncExternalStore` re-renders whenever the snapshot's identity
// changes, and a fresh object on every read would never settle.
const ABSENT: VoiceAvailability = { kind: "absent" };
const AVAILABLE: VoiceAvailability = { kind: "available" };
const OS_TOO_OLD: VoiceAvailability = {
  kind: "unavailable",
  reason: "os-too-old",
  retryable: false,
};
const NO_MICROPHONE: VoiceAvailability = {
  kind: "unavailable",
  reason: "no-microphone",
  retryable: false,
};
const NO_RECOGNITION: VoiceAvailability = {
  kind: "unavailable",
  reason: "no-recognition",
  retryable: false,
};
const NO_RECOGNITION_LEARNED: VoiceAvailability = {
  kind: "unavailable",
  reason: "no-recognition",
  retryable: true,
};

/** What does not change while the app runs, read once. */
type Fixed = {
  support: ReturnType<typeof voiceSupport>;
  onDeviceRecognition: boolean;
};

let fixed: Fixed | undefined;
/** `false` only once the device has said it has no microphone. */
let hasMicrophone = true;
let probeStarted = false;
let learnedUnavailable = false;
const listeners = createListeners();

function readFixed(): Fixed {
  if (fixed) return fixed;
  const support = voiceSupport();
  fixed = {
    support,
    onDeviceRecognition:
      support !== "supported" ||
      (getSpeechRecognizer()?.supportsOnDeviceRecognition() ?? true),
  };
  return fixed;
}

/**
 * Asks Android once per app start whether the device has a microphone.
 *
 * `expo-device` is looked up by name rather than imported, as
 * `expo-speech-recognition` is in `getSpeechRecognizer`: a development
 * build made before the dependency was added, or Expo Go, then simply has
 * no answer instead of failing as the app starts. Until the answer comes,
 * and whenever there is none (no module, no function, an error), the
 * device counts as having a microphone: not knowing never hides the
 * feature from a player who could use it.
 */
function probeMicrophone() {
  if (probeStarted) return;
  probeStarted = true;
  if (Platform.OS !== "android") return;
  if (readFixed().support !== "supported") return;
  try {
    const device = requireOptionalNativeModule<{
      hasPlatformFeatureAsync?: (feature: string) => Promise<boolean>;
    }>("ExpoDevice");
    const answer = device?.hasPlatformFeatureAsync?.(
      "android.hardware.microphone",
    );
    void answer?.then(
      (present) => {
        if (present !== false || !hasMicrophone) return;
        hasMicrophone = false;
        listeners.notify();
      },
      () => {},
    );
  } catch {
    // Counted as having a microphone, as above.
  }
}

function getSnapshot(): VoiceAvailability {
  const { support, onDeviceRecognition } = readFixed();
  if (support === "absent") return ABSENT;
  if (support === "os-too-old") return OS_TOO_OLD;
  if (!hasMicrophone) return NO_MICROPHONE;
  if (!onDeviceRecognition) return NO_RECOGNITION;
  if (learnedUnavailable) return NO_RECOGNITION_LEARNED;
  return AVAILABLE;
}

function subscribe(listener: () => void) {
  const unsubscribe = listeners.subscribe(listener);
  probeMicrophone();
  return unsubscribe;
}

/**
 * Whether spoken input can be used here (`VoiceAvailability`), updated when
 * the microphone check answers or a listening session is refused. The same
 * state is always the same object.
 */
export function useVoiceAvailability(): VoiceAvailability {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Records that a listening session ended `unavailable`: the device refused
 * to recognize the app's language on the device (iOS `not-allowed`,
 * `service-not-allowed`, `language-not-supported`; Android
 * `language-not-supported`).
 *
 * Kept in memory only, forgotten when the app starts again. The usual cause
 * on iOS, Siri and Dictation both off, is fixed in the Settings app, so a
 * stored verdict would need a way to lift it. Nothing starts listening by
 * itself on the next start either: the remembered panel has been put back
 * to the keypad (`useDockVoiceFallback`). The cost is one press per app
 * start before the player learns it again.
 */
export function reportVoiceUnavailable(): void {
  if (learnedUnavailable) return;
  learnedUnavailable = true;
  listeners.notify();
}

/**
 * Forgets what `reportVoiceUnavailable` recorded, for a player who has
 * switched Siri or Dictation on and presses the microphone to try again
 * without restarting the app. If listening is refused again, it is simply
 * recorded again.
 */
export function retryVoice(): void {
  if (!learnedUnavailable) return;
  learnedUnavailable = false;
  listeners.notify();
}

/** Forgets everything read or learned, so each test starts as an app start. */
export function resetVoiceAvailabilityForTests(): void {
  fixed = undefined;
  hasMicrophone = true;
  probeStarted = false;
  learnedUnavailable = false;
  listeners.clear();
}
