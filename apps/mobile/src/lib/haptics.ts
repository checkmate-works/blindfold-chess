import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";
import { createListeners } from "./listeners";

/**
 * Every vibration the app makes, one function per thing that happened, and
 * the player's switch that silences all of them.
 *
 * Screens call these instead of `expo-haptics`, so that one event always
 * feels the same wherever it happens and the off switch has one place to
 * act; the `ban/direct-haptics` lint rule keeps it that way. Which events
 * vibrate, and what each one means, follows Apple's haptics guidance and is
 * the same on both platforms. How it is played differs:
 *
 * | Event                                   | Function                 | iOS                 | Android      |
 * | --------------------------------------- | ------------------------ | ------------------- | ------------ |
 * | the microphone is ready for a move      | `microphoneReadyHaptics()` | impact, light       | `Confirm`    |
 * | a practice answer was right             | `answerHaptics(true)`    | impact, light       | `Confirm`    |
 * | a practice answer was wrong             | `answerHaptics(false)`   | notification, error | `Reject`     |
 * | a move was refused (illegal, revisited) | `moveRejectedHaptics()`  | notification, error | `Reject`     |
 * | the opponent (engine, puzzle) moved     | `opponentMovedHaptics()` | impact, medium      | none         |
 * | a piece was picked up on a board        | `pieceLiftedHaptics()`   | selection           | `Drag_Start` |
 *
 * On iOS a right answer is a light tap rather than the success
 * notification: the player expects to be right, so the buzz that has to
 * stand out is the wrong one, and Success and Error are two similar triple
 * patterns that are hard to tell apart under a thumb. A legal move of the
 * player's own in an AI game makes no vibration at all: it is the expected
 * outcome of every turn, the board already shows it, and a buzz on each of
 * forty moves would wear the signal out before a refusal needs it. A
 * choice made in a picker stays silent for the same reason, so the error
 * remains the buzz that stands out.
 *
 * Android plays only the system's own feedback constants
 * (`performAndroidHapticsAsync`, which is `View.performHapticFeedback`).
 * Those are tuned per device and silenced by the system's touch-feedback
 * setting. The other `expo-haptics` functions are never called there: on
 * Android they drive the vibrator with fixed waveforms that imitate the iOS
 * patterns, the kind Android's guidance tells apps to avoid for touch
 * feedback because it rings on weak actuators.
 * The constants are named for what the user did, so each event gets the one
 * whose meaning matches, and an event with no match stays silent rather
 * than borrowing one:
 *
 * - `Confirm` and `Reject` are the platform's pair for an interaction that
 *   succeeded or failed, designed to be told apart. Android has no reason
 *   to step a right answer down to an impact as iOS does.
 * - `Drag_Start` is defined as a dragged object being picked up.
 * - The opponent's move is not something the user did, and no constant
 *   describes it. The reply strip and the board show it, as they do for a
 *   player who has vibration switched off.
 *
 * A constant newer than the device's Android version (`Confirm` and
 * `Reject` before Android 11, `Drag_Start` before Android 14) makes the
 * library reject instead of vibrating. That rejection is swallowed like
 * every other failure here, so those devices are silent for that event:
 * a vibration that does not happen is never a reason to interrupt a move.
 */
type Pattern = {
  readonly ios: () => Promise<void>;
  /** `null`: this event makes no vibration on Android. */
  readonly android: Haptics.AndroidHaptics | null;
};

const TAP_LIGHT: Pattern = {
  ios: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  android: Haptics.AndroidHaptics.Confirm,
};

const ERROR: Pattern = {
  ios: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
  android: Haptics.AndroidHaptics.Reject,
};

const TAP_MEDIUM: Pattern = {
  ios: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  android: null,
};

const LIFT: Pattern = {
  ios: () => Haptics.selectionAsync(),
  android: Haptics.AndroidHaptics.Drag_Start,
};

const STORAGE_KEY = "HAPTICS_ENABLED";

let enabled = true;
const listeners = createListeners();

/**
 * Reads the stored switch into memory. Called once at startup, before the
 * first screen is drawn, so that every function below can check the switch
 * synchronously at the moment it fires. Anything but a stored `"false"`
 * (nothing stored, a read that failed) leaves vibration on, the default.
 * Never rejects.
 */
export async function loadHapticsPreference(): Promise<void> {
  const stored = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null);
  enabled = stored !== "false";
  listeners.notify();
}

/** Turns every vibration on or off and keeps the choice on the device. */
export function setHapticsEnabled(value: boolean): void {
  enabled = value;
  listeners.notify();
  void AsyncStorage.setItem(STORAGE_KEY, String(value)).catch(() => {});
}

export function isHapticsEnabled(): boolean {
  return enabled;
}

/** The switch's current value, for the settings row. */
export function useHapticsEnabled(): boolean {
  return useSyncExternalStore(
    listeners.subscribe,
    isHapticsEnabled,
    isHapticsEnabled,
  );
}

/**
 * Plays one pattern if the switch is on. Not awaited, and a failure is
 * dropped: Low Power Mode, an active camera, a device without an actuator
 * and an Android version older than the constant all end here, and none of
 * them should hold up or surface in the action that caused the vibration.
 */
function play(pattern: Pattern): void {
  if (!enabled) return;
  if (Platform.OS === "android") {
    if (pattern.android === null) return;
    Haptics.performAndroidHapticsAsync(pattern.android).catch(() => {});
    return;
  }
  pattern.ios().catch(() => {});
}

/**
 * A practice answer was graded. Shaped as the `onAnswerEffect` of the timed
 * session hooks and the `onFeedbackStart` of `useBatchTrainingSession`, so
 * the timed and training screens of a module feel the same.
 */
export function answerHaptics(correct: boolean): void {
  play(correct ? TAP_LIGHT : ERROR);
}

/** The player's move was refused: illegal, or a square already visited. */
export function moveRejectedHaptics(): void {
  play(ERROR);
}

/** The other side (the engine, a puzzle's scripted reply) made its move. */
export function opponentMovedHaptics(): void {
  play(TAP_MEDIUM);
}

/**
 * A piece was picked up and starts following the finger. On iOS, selection
 * rather than a light impact: a right answer already uses the light impact,
 * and lifting a piece is the start of a choice, not its outcome.
 */
export function pieceLiftedHaptics(): void {
  play(LIFT);
}

/** The recognizer confirmed the player can start speaking. */
export function microphoneReadyHaptics(): void {
  play(TAP_LIGHT);
}

export function resetHapticsForTests(): void {
  enabled = true;
  listeners.clear();
}
