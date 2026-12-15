import { useAsyncStorageSettings } from "../../lib/persistent-settings/useAsyncStorageSettings";

export type VoiceInputSettings = {
  /**
   * Whether a spoken move is played as soon as it is recognized. Off by
   * default: the move is put in the keypad's field and the player sends it,
   * because a mishearing that happens to be legal would otherwise be on the
   * board, and taking it back is logged as a take-back. A player who trusts
   * their recognizer, or plays without looking at the screen, turns it on.
   */
  autoSubmit: boolean;
};

export const DEFAULT_VOICE_INPUT_SETTINGS: VoiceInputSettings = {
  autoSubmit: false,
};

const STORAGE_KEY = "VOICE_INPUT_SETTINGS";

/**
 * The spoken move input's settings, on this device only. They are the
 * app's and not part of the shared game preferences: the web has no spoken
 * input for them to mean anything to.
 */
export const useVoiceInputSettings = () =>
  useAsyncStorageSettings<VoiceInputSettings>(
    STORAGE_KEY,
    DEFAULT_VOICE_INPUT_SETTINGS,
  );
