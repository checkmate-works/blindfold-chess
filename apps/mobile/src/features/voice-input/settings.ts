import { useAsyncStorageSettings } from "../../lib/persistent-settings/useAsyncStorageSettings";

export type VoiceInputSettings = {
  /**
   * Whether a spoken move is played as soon as it is recognized as a legal
   * move. On by default: the voice panel exists for playing without
   * looking at the screen, and a move that waits for the submit key makes
   * the player look. A mishearing that happens to be legal is then on the
   * board, and taking it back is logged as a take-back; a player who would
   * rather check each move turns it off, and the move then waits in the
   * field for the submit key.
   */
  autoSubmit: boolean;
  /**
   * Whether the AI's reply is read aloud while the voice panel is open.
   * Together with listening again once it is read, this is what lets a
   * game be played by ear alone.
   */
  spokenGuidance: boolean;
  speakAiMoves: boolean;
  speakOwnMoves: boolean;
};

export const DEFAULT_VOICE_INPUT_SETTINGS: VoiceInputSettings = {
  autoSubmit: true,
  speakOwnMoves: false,
  spokenGuidance: false,
  speakAiMoves: true,
};

const STORAGE_KEY = "VOICE_INPUT_SETTINGS";

/**
 * The spoken move input's settings, on this device only. They are the
 * app's and not part of the shared game preferences: the web has no spoken
 * input for them to mean anything to. The voice panel switches them, as
 * does the settings screen; both read this one store.
 */
export const useVoiceInputSettings = () =>
  useAsyncStorageSettings<VoiceInputSettings>(
    STORAGE_KEY,
    DEFAULT_VOICE_INPUT_SETTINGS,
  );
