import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import type {
  ExpoSpeechRecognitionErrorCode,
  ExpoSpeechRecognitionNativeEventMap,
  ExpoSpeechRecognitionOptions,
} from "expo-speech-recognition";

/**
 * Why a listening session produced no transcript, as far as the player can
 * do something about it:
 *
 * - `not-heard`: it ran and heard nothing it could write down.
 * - `unavailable`: this device has no on-device recognition for the
 *   language (or none at all, or it is switched off in the system
 *   settings), so nothing can be recognized without sending audio away.
 * - `failed`: anything else (the microphone was taken by a call, the
 *   recognizer was busy).
 */
export type SpeechProblem = "not-heard" | "unavailable" | "failed";

export type SpeechEvents = {
  /** The microphone is open: the moment to speak. */
  onStart: () => void;
  /** The final alternatives for what was said, most likely first. */
  onTranscripts: (transcripts: string[]) => void;
  onProblem: (problem: SpeechProblem) => void;
  /** Always last, whatever came before it. */
  onEnd: () => void;
};

/**
 * The speech recognition the move input needs, cut down to that: one
 * utterance at a time, recognized on the device.
 */
export type SpeechRecognizer = {
  requestMicrophonePermission: () => Promise<{
    granted: boolean;
    /** `false` once the system no longer shows its prompt. */
    canAskAgain: boolean;
  }>;
  /**
   * Whether the on-device model for `lang` is there. Only Android can
   * tell before listening; iOS answers `true` and reports a missing model
   * as `unavailable` when asked to listen.
   */
  hasOnDeviceModel: (lang: string) => Promise<boolean>;
  /** Android: opens the system's download of the model for `lang`. */
  downloadOnDeviceModel: (lang: string) => void;
  /**
   * Listens for one utterance and returns the function that stops
   * delivering its events. `phrases` are words to expect.
   */
  listen: (
    options: { lang: string; phrases: readonly string[] },
    events: SpeechEvents,
  ) => () => void;
  /** Stops listening at once, with no result. */
  abort: () => void;
};

type Subscription = { remove: () => void };

/** The part of `expo-speech-recognition`'s native module used here. */
type NativeSpeechModule = {
  start: (options: ExpoSpeechRecognitionOptions) => void;
  abort: () => void;
  requestMicrophonePermissionsAsync: () => Promise<{
    granted: boolean;
    canAskAgain: boolean;
  }>;
  getSupportedLocales: (options: object) => Promise<{
    installedLocales: string[];
  }>;
  androidTriggerOfflineModelDownload: (options: {
    locale: string;
  }) => Promise<unknown>;
  addListener: <K extends keyof ExpoSpeechRecognitionNativeEventMap>(
    event: K,
    listener: (event: ExpoSpeechRecognitionNativeEventMap[K]) => void,
  ) => Subscription;
};

/**
 * Android's first version with an on-device recognizer an app can ask for
 * by name (`createOnDeviceSpeechRecognizer`, API 33). Below it the system
 * hands back its ordinary recognizer, which may send the audio to a
 * server, so the feature is not offered there at all.
 */
const ANDROID_ON_DEVICE_MIN_API = 33;

const PROBLEMS: Partial<Record<ExpoSpeechRecognitionErrorCode, SpeechProblem>> =
  {
    "no-speech": "not-heard",
    "speech-timeout": "not-heard",
    // The microphone permission is asked for before listening, so by then
    // "not allowed" means what iOS says when the language has no on-device
    // model, or Siri & Dictation is off.
    "not-allowed": "unavailable",
    "service-not-allowed": "unavailable",
    "language-not-supported": "unavailable",
  };

function createRecognizer(native: NativeSpeechModule): SpeechRecognizer {
  return {
    requestMicrophonePermission: async () => {
      const { granted, canAskAgain } =
        await native.requestMicrophonePermissionsAsync();
      return { granted, canAskAgain };
    },
    hasOnDeviceModel: async (lang) => {
      if (Platform.OS !== "android") return true;
      try {
        const { installedLocales } = await native.getSupportedLocales({});
        return installedLocales.includes(lang);
      } catch {
        return false;
      }
    },
    downloadOnDeviceModel: (lang) => {
      // The system shows its own dialog or schedules the download; either
      // way the player tries the microphone again afterwards.
      native
        .androidTriggerOfflineModelDownload({ locale: lang })
        .catch(() => {});
    },
    listen: ({ lang, phrases }, events) => {
      const subscriptions: Subscription[] = [];
      const stop = () => subscriptions.forEach((s) => s.remove());
      subscriptions.push(
        native.addListener("start", () => events.onStart()),
        native.addListener("result", (event) => {
          if (!event.isFinal) return;
          events.onTranscripts(event.results.map((r) => r.transcript));
        }),
        native.addListener("nomatch", () => events.onProblem("not-heard")),
        native.addListener("error", (event) => {
          // The app's own `abort` needs no telling.
          if (event.error === "aborted") return;
          events.onProblem(PROBLEMS[event.error] ?? "failed");
        }),
        native.addListener("end", () => {
          stop();
          events.onEnd();
        }),
      );
      native.start({
        lang,
        interimResults: false,
        maxAlternatives: 5,
        continuous: false,
        // The audio never leaves the device: with this set, iOS refuses to
        // start where it has no on-device model and Android (API 33+) uses
        // its on-device recognizer. It is also why only the microphone
        // permission is asked for; iOS's separate speech-recognition
        // permission covers sending audio to Apple.
        requiresOnDeviceRecognition: true,
        addsPunctuation: false,
        contextualStrings: [...phrases],
        // A move is two or three short words; this hint is the one meant
        // for brief utterances, which plain dictation tends to wait on.
        iosTaskHint: "confirmation",
      });
      return stop;
    },
    abort: () => native.abort(),
  };
}

let recognizer: SpeechRecognizer | null | undefined;

/**
 * The device's speech recognizer, or `null` where spoken input is not
 * offered: in a build without the native module (Expo Go, the browser
 * preview) and on Android before 13, which cannot promise on-device
 * recognition.
 *
 * The module is looked up by name instead of importing
 * `expo-speech-recognition`, whose entry file throws where the native
 * module is missing and would take the whole app down in Expo Go.
 */
export function getSpeechRecognizer(): SpeechRecognizer | null {
  if (recognizer !== undefined) return recognizer;
  const supported =
    Platform.OS === "ios" ||
    (Platform.OS === "android" &&
      Number(Platform.Version) >= ANDROID_ON_DEVICE_MIN_API);
  const native = supported
    ? requireOptionalNativeModule<NativeSpeechModule>("ExpoSpeechRecognition")
    : null;
  recognizer = native ? createRecognizer(native) : null;
  return recognizer;
}
