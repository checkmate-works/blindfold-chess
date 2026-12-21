/**
 * Shake to take back (シェイクで待った): whether shaking the device asks to
 * take back a move in an AI game.
 *
 * The setting is the app's own, on this device only, and not part of the
 * shared game preferences: the web has no shake gesture for it to mean
 * anything to (the spoken move input's settings are kept the same way). It
 * is on by default. WCAG 2.5.4 (Motion Actuation) asks that a function run
 * by moving the device can also be run from the interface and can be
 * turned off: the take-back stays in the game's menu, and this setting,
 * shown with the board settings on the settings tab, turns the gesture off.
 *
 * iOS has its own accessibility setting, Shake to Undo, which this does not
 * read: React Native's `AccessibilityInfo` has no API for it, and reading it
 * would need a native module of the app's own. A player who does not want
 * the gesture turns it off here.
 */
import { useAsyncStorageSettings } from "../../../lib/persistent-settings/useAsyncStorageSettings";

export type ShakeUndoSettings = {
  /** Whether a shake during an AI game asks to take back a move. */
  enabled: boolean;
};

export const DEFAULT_SHAKE_UNDO_SETTINGS: ShakeUndoSettings = {
  enabled: true,
};

const STORAGE_KEY = "SHAKE_UNDO_SETTINGS";

/**
 * The shake gesture's setting, read and written by both the AI game and the
 * settings screen through this one store.
 */
export const useShakeUndoSettings = () =>
  useAsyncStorageSettings<ShakeUndoSettings>(
    STORAGE_KEY,
    DEFAULT_SHAKE_UNDO_SETTINGS,
  );
