import { useAsyncStorageSettings } from "../../lib/persistent-settings/useAsyncStorageSettings";

/**
 * Which panel the move input dock has open, on whichever screen it is:
 * none, the keypad, or the voice panel. Only one at a time.
 */
export type InputDockMode = "closed" | "keys" | "voice";

type InputDockSettings = { mode: InputDockMode };

/**
 * The keypad, for a player who has never chosen: it is what the screen
 * showed before the dock, always open.
 */
const DEFAULTS: InputDockSettings = { mode: "keys" };

/**
 * The panel the player had open last, on this device, so the next screen
 * that asks for a move opens with the same one: one memory for every
 * screen, so a player who plays by voice starts listening at once wherever
 * they go, and one who types finds the keypad where it was. A voice panel
 * that turns out unusable is not kept: `useDockVoiceFallback` puts the
 * keypad back.
 *
 * The storage key is still `AI_GAME_INPUT_DOCK`, the name from when the
 * dock existed only in the game against the AI: renaming it would drop
 * the panel every existing player chose.
 */
export const useInputDockMode = () =>
  useAsyncStorageSettings<InputDockSettings>("AI_GAME_INPUT_DOCK", DEFAULTS);
