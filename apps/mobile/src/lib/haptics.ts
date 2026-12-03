import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";

/**
 * Every vibration the app makes, one function per thing that happened, and
 * the player's switch that silences all of them.
 *
 * Screens call these instead of `expo-haptics`, so that one event always
 * feels the same wherever it happens and the off switch has one place to
 * act. The mapping follows Apple's haptics guidance:
 *
 * | Event                                   | Function          | Feel                 |
 * | --------------------------------------- | ----------------- | -------------------- |
 * | a practice answer was right             | `answer(true)`    | impact, light        |
 * | a practice answer was wrong             | `answer(false)`   | notification, error  |
 * | a move was refused (illegal, revisited) | `moveRejected()`  | notification, error  |
 * | the opponent (engine, puzzle) moved     | `opponentMoved()` | impact, medium       |
 * | a piece was picked up on a board        | `pieceLifted()`   | selection            |
 *
 * A right answer is a light tap rather than the success notification: the
 * player expects to be right, so the buzz that has to stand out is the
 * wrong one, and Success and Error are two similar triple patterns that are
 * hard to tell apart under a thumb. A legal move of the player's own in an
 * AI game makes no vibration at all: it is the expected outcome of every
 * turn, the board already shows it, and a buzz on each of forty moves would
 * wear the signal out before a refusal needs it.
 */

const STORAGE_KEY = "HAPTICS_ENABLED";

let enabled = true;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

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
  notify();
}

/** Turns every vibration on or off and keeps the choice on the device. */
export function setHapticsEnabled(value: boolean): void {
  enabled = value;
  notify();
  void AsyncStorage.setItem(STORAGE_KEY, String(value)).catch(() => {});
}

export function isHapticsEnabled(): boolean {
  return enabled;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The switch's current value, for the settings row. */
export function useHapticsEnabled(): boolean {
  return useSyncExternalStore(subscribe, isHapticsEnabled, isHapticsEnabled);
}

/**
 * A practice answer was graded. Shaped as the `onAnswerEffect` of the timed
 * session hooks and the `onFeedbackStart` of `useBatchTrainingSession`, so
 * the timed and training screens of a module feel the same.
 */
export function answerHaptics(correct: boolean): void {
  if (!enabled) return;
  if (correct) {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } else {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  }
}

/** The player's move was refused: illegal, or a square already visited. */
export function moveRejectedHaptics(): void {
  if (!enabled) return;
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
}

/** The other side (the engine, a puzzle's scripted reply) made its move. */
export function opponentMovedHaptics(): void {
  if (!enabled) return;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
}

/**
 * A piece was picked up and starts following the finger. Selection rather
 * than a light impact: a right answer already uses the light impact, and
 * lifting a piece is the start of a choice, not its outcome.
 */
export function pieceLiftedHaptics(): void {
  if (!enabled) return;
  void Haptics.selectionAsync();
}

export function resetHapticsForTests(): void {
  enabled = true;
  listeners.clear();
}
