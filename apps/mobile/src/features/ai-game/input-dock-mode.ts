import { useAsyncStorageSettings } from "../../lib/persistent-settings/useAsyncStorageSettings";

/**
 * Which panel the AI game's input dock has open: none, the keypad, or the
 * voice panel. Only one at a time.
 */
export type InputDockMode = "closed" | "keys" | "voice";

type InputDockSettings = { mode: InputDockMode };

/**
 * The keypad, for a player who has never chosen: it is what the screen
 * showed before the dock, always open.
 */
const DEFAULTS: InputDockSettings = { mode: "keys" };

/**
 * The panel the player had open last, on this device, so the next game
 * opens with the same one: a player who plays by voice starts listening
 * at once, and one who types finds the keypad where it was. A voice panel
 * that turns out unusable is not kept: `useDockVoiceFallback` puts the
 * keypad back.
 */
export const useInputDockMode = () =>
  useAsyncStorageSettings<InputDockSettings>("AI_GAME_INPUT_DOCK", DEFAULTS);
