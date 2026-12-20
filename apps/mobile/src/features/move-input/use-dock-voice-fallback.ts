import { useEffect, useRef, useState } from "react";

import {
  retryVoice,
  type VoiceAvailability,
} from "../voice-input/voice-availability";
import type { InputDockMode } from "./input-dock-mode";

type Options = {
  /** Whether the remembered panel has been read from storage. */
  loaded: boolean;
  /** The remembered panel (`useInputDockMode`). */
  storedMode: InputDockMode;
  storeMode: (mode: InputDockMode) => void;
  availability: VoiceAvailability;
};

type DockVoiceFallback = {
  /** The panel the dock shows. */
  mode: InputDockMode;
  /** What the dock's switches and "Close" call. */
  changeMode: (mode: InputDockMode) => void;
  /**
   * Present while voice is unavailable for a reason that may have gone
   * away (`retryable`): forgets it and opens the voice panel again.
   */
  retry?: () => void;
};

/**
 * Which panel the move input dock shows, on any screen, once voice input
 * turns out unusable (使えない音声入力からのドックの戻し方).
 *
 * @description
 * Where voice is unavailable, the dock's voice panel is replaced by the
 * reason it cannot be used, and the dimmed microphone opens that reason.
 *
 * When voice turns out unavailable while the remembered panel is the
 * voice panel, the memory is put back to the keypad, so the next screen
 * does not open on a panel that cannot work, and the reason is shown once,
 * there and then: silently switching to the keypad would leave a player
 * who expected to speak with no idea what happened.
 *
 * Opening the reason from the dimmed microphone is never remembered;
 * choosing the keypad or closing the panel is, as usual.
 *
 * For a reason that may have gone away (Siri or Dictation switched on
 * since), `retry` forgets what was learned and opens the voice panel again,
 * remembered as such. Should listening be refused again, the memory goes
 * back to the keypad as above, once per refusal.
 */
export function useDockVoiceFallback({
  loaded,
  storedMode,
  storeMode,
  availability,
}: Options): DockVoiceFallback {
  const unavailable = availability.kind === "unavailable";
  const [reasonShown, setReasonShown] = useState(false);
  // The reason belongs to voice being unavailable: once it is available
  // again, it was never open.
  if (!unavailable && reasonShown) setReasonShown(false);
  const fallsBack = unavailable && loaded && storedMode === "voice";
  if (fallsBack && !reasonShown) setReasonShown(true);

  // `storeMode` may be a new function on every render; the write-back
  // below must run once per fall-back, not once per render.
  const store = useRef(storeMode);
  useEffect(() => {
    store.current = storeMode;
  });
  useEffect(() => {
    if (fallsBack) store.current("keys");
  }, [fallsBack]);

  if (!unavailable) {
    return { mode: storedMode, changeMode: storeMode };
  }
  return {
    // The remembered "voice" may still show for the one render before the
    // keypad is written back; the reason is open by then anyway.
    mode: reasonShown ? "voice" : storedMode,
    changeMode: (mode) => {
      if (mode === "voice") {
        setReasonShown(true);
        return;
      }
      setReasonShown(false);
      storeMode(mode);
    },
    retry: availability.retryable
      ? () => {
          retryVoice();
          setReasonShown(false);
          storeMode("voice");
        }
      : undefined,
  };
}
