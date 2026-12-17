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
  /** Alternatives for the current segment. A final segment need not end listening. */
  onTranscripts: (transcripts: string[], isFinal: boolean) => void;
  onProblem: (problem: SpeechProblem) => void;
  /** The input level, 0 (nothing audible) to 1, about ten times a second. */
  onVolume: (level: number) => void;
  /** Always last, whatever came before it. */
  onEnd: () => void;
};

/**
 * The speech recognition the move input needs, cut down to that: one
 * on-device session per move, possibly spanning several utterances.
 *
 * In expo-speech-recognition 58.2, continuous mode disables the iOS
 * three-second inactivity timer and lets iOS 18+ metadata-based finals
 * through without closing the task. A true task final still ends it.
 * Android 13+ streams AudioRecord through EXTRA_AUDIO_SOURCE and requests
 * EXTRA_SEGMENTED_SESSION, EXTRA_PARTIAL_RESULTS and EXTRA_BIASING_STRINGS
 * (contextualStrings). The recognition service decides when to split and
 * which hints to honor. onSegmentResults is final for one segment only.
 * Ordinary onResults, onEndOfSegmentedSession and errors including speech
 * timeout tear down the session. Neither interim delivery nor a particular
 * silence interval is guaranteed.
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
   * Whether the device has an on-device recognizer at all, known before
   * anything is listened to. A `false` is final for this device: nothing
   * the player can switch on makes one appear.
   *
   * Android asks the system (`SpeechRecognizer.isOnDeviceRecognitionAvailable`)
   * and answers `true` if asking fails, so an unexpected error never hides
   * the feature. iOS always answers `true`: its own
   * `supportsOnDeviceRecognition` looks at the recognizer for the device's
   * default locale, which says nothing about the app's language. There it is
   * only known by listening, which ends `unavailable` where the language
   * has no on-device model or Siri and Dictation are both off.
   */
  supportsOnDeviceRecognition: () => boolean;
  /**
   * Listens for one move and returns the function that stops
   * delivering its events. `phrases` are what to expect: the chess words
   * of the language and the moves of the position (`spokenMovePhrases`).
   */
  listen: (
    options: { lang: string; phrases: readonly string[] },
    events: SpeechEvents,
  ) => () => void;
  /** Pending until the previous abort releases the microphone. */
  pendingRelease: () => Promise<void> | undefined;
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
  supportsOnDeviceRecognition: () => boolean;
  /** iOS only. */
  setCategoryIOS?: (options: {
    category: "playback";
    categoryOptions: "duckOthers"[];
    mode: "spokenAudio";
  }) => void;
  /** iOS only. */
  setAudioSessionActiveIOS?: (value: boolean) => void;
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
  let release: Promise<void> | undefined;
  return {
    pendingRelease: () => release,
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
    supportsOnDeviceRecognition: () => {
      if (Platform.OS !== "android") return true;
      try {
        return native.supportsOnDeviceRecognition();
      } catch {
        return true;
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
          events.onTranscripts(
            event.results.map((r) => r.transcript),
            event.isFinal,
          );
        }),
        native.addListener("nomatch", () => events.onProblem("not-heard")),
        // The module reports -2 to 10 and calls anything below 0 inaudible.
        native.addListener("volumechange", (event) =>
          events.onVolume(Math.min(Math.max(event.value / 10, 0), 1)),
        ),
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
        interimResults: true,
        maxAlternatives: 5,
        continuous: true,
        // The audio never leaves the device: with this set, iOS refuses to
        // start where it has no on-device model and Android (API 33+) uses
        // its on-device recognizer. It is also why only the microphone
        // permission is asked for; iOS's separate speech-recognition
        // permission covers sending audio to Apple.
        requiresOnDeviceRecognition: true,
        addsPunctuation: false,
        contextualStrings: [...phrases],
        iosTaskHint: "dictation",
        androidAudioFocus: false,
        volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
      });
      return stop;
    },
    abort: () => {
      // Native events carry no session ID. Wait for teardown before a new
      // listener can receive this abort's end or the AI starts speaking.
      release = new Promise<void>((resolve) => {
        const end = native.addListener("end", () => {
          end.remove();
          release = undefined;
          resolve();
        });
      });
      native.abort();
    },
  };
}

let recognizer: SpeechRecognizer | null | undefined;

const isOnDeviceCapableOS = () =>
  Platform.OS === "ios" ||
  (Platform.OS === "android" &&
    Number(Platform.Version) >= ANDROID_ON_DEVICE_MIN_API);

/**
 * The device's speech recognizer, or `null` where nothing may be listened
 * to: in a build without the native module (Expo Go, the browser preview)
 * and on Android before 13, which cannot promise on-device recognition.
 *
 * The `null` on old Android stays whatever the screen shows there (a dimmed
 * microphone that explains why, `voiceSupport`): it is what guarantees the
 * system's ordinary recognizer, which may send the audio to a server, is
 * never started.
 *
 * The module is looked up by name instead of importing
 * `expo-speech-recognition`, whose entry file throws where the native
 * module is missing and would take the whole app down in Expo Go.
 */
export function getSpeechRecognizer(): SpeechRecognizer | null {
  if (recognizer !== undefined) return recognizer;
  const native = isOnDeviceCapableOS()
    ? requireOptionalNativeModule<NativeSpeechModule>("ExpoSpeechRecognition")
    : null;
  recognizer = native ? createRecognizer(native) : null;
  return recognizer;
}

/**
 * Whether this build and OS can offer spoken input, for deciding what the
 * screen shows rather than whether anything listens (`getSpeechRecognizer`
 * decides that, and returns `null` on old Android whatever this says):
 *
 * - `absent`: the build has no speech module (Expo Go, the browser preview)
 *   or the platform is neither iOS nor Android. A matter of the build, not
 *   of the player's device, so there is nothing to tell the player and no
 *   microphone is shown.
 * - `os-too-old`: Android 12 or earlier with the module present. The
 *   microphone is shown dimmed and says Android 13 is needed.
 * - `supported`: iOS, or Android 13+, with the module present.
 */
export function voiceSupport(): "absent" | "os-too-old" | "supported" {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return "absent";
  if (!requireOptionalNativeModule("ExpoSpeechRecognition")) return "absent";
  return isOnDeviceCapableOS() ? "supported" : "os-too-old";
}

/**
 * Sets the app's audio session up for reading a move aloud (iOS; nothing
 * elsewhere, or without the native module).
 *
 * @description
 * The recognizer sets the app's audio session to record (`playAndRecord`
 * in `measurement` mode) each time it starts listening and leaves it
 * active when it stops: expo-speech-recognition 58.2 never deactivates it
 * or puts the category back. A system voice speaking beside that session
 * on one of its own was heard only some of the time, and quietly when it
 * was. The voice is therefore given the app's session, switched to
 * `playback` with the `spokenAudio` mode first; the recognizer's next
 * start switches it back to recording.
 *
 * `playback` also plays with the ring/silent switch on silent, as a
 * reading the player switched on in the voice panel should. Other audio
 * (music) is lowered while the move is read, not stopped.
 *
 * @returns whether the app's session is now set up for the voice, which
 * should then speak on it rather than on a session of its own.
 */
export function prepareAudioSessionForSpeech(): boolean {
  if (Platform.OS !== "ios") return false;
  const native = requireOptionalNativeModule<NativeSpeechModule>(
    "ExpoSpeechRecognition",
  );
  if (!native?.setCategoryIOS || !native.setAudioSessionActiveIOS) return false;
  try {
    native.setCategoryIOS({
      category: "playback",
      categoryOptions: ["duckOthers"],
      mode: "spokenAudio",
    });
    native.setAudioSessionActiveIOS(true);
    return true;
  } catch {
    // Left to a session of the voice's own, as before.
    return false;
  }
}
