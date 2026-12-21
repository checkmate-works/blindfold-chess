import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { useIsFocused } from "expo-router";
import * as Linking from "expo-linking";
import type { AlgebraicNotation } from "@blindfold-chess/types";

import type { ButtonInputHandle } from "../ai-game/components/ButtonInput";
import { useVoiceInputSettings } from "../voice-input/settings";
import { useVoicePanel } from "../voice-input/useVoicePanel";
import {
  reportVoiceUnavailable,
  useVoiceAvailability,
} from "../voice-input/voice-availability";
import { useInputDockMode } from "./input-dock-mode";
import type { MoveInputDock } from "./MoveInputDock";
import { useDockVoiceFallback } from "./use-dock-voice-fallback";

/**
 * Where a move came from: `"typed"` is the keypad, the field (the system
 * keyboard included) and its submit key, a spoken move put in the field
 * and sent from there among them; `"voice"` is a spoken move played the
 * moment it was heard, which left nothing in the field.
 */
export type MoveInputSource = "typed" | "voice";

type Options = {
  /** The position the move is entered in. */
  fen: string;
  /** Whether the player may enter a move now. */
  enabled: boolean;
  /**
   * A dialog or sheet of the screen's own is up: the microphone closes,
   * readings go on, and listening picks up where it was.
   */
  suspended?: boolean;
  /**
   * Plays or grades the move; returns whether the screen took it. A
   * refused typed move stays in the field; after a refused spoken one the
   * microphone listens again.
   *
   * A boolean, not a `void`, because a puzzle or a recalled game has moves
   * that are legal but wrong: the screen refuses them and the position
   * (`fen`) stays as it was. The voice panel stops listening once it has
   * sent a move and starts again on a new position; told nothing, it would
   * wait on a position that never changes. In a game against the AI a
   * spoken move is always legal, so it is never refused there.
   *
   * May be a new function on every render, as `onEdit` may: the hook calls
   * the latest one and hands the dock and the voice panel its own stable
   * callbacks.
   */
  onSubmit: (move: AlgebraicNotation, source: MoveInputSource) => boolean;
  /**
   * Every key that changes the typed move, and a heard move put in the
   * field: the screen drops its message about the previous move.
   */
  onEdit?: () => void;
  /** Moves made in the session so far. */
  ply: number;
  /**
   * The move at `ply - 1` when the player entered it themselves and it was
   * taken; null otherwise (the opponent's, a hint's, a revealed answer).
   *
   * Read aloud as "You played …" (`speakOwnMoves`), so it must be a move
   * the player made: said of a move a hint or "I don't know" played, it
   * would be wrong, and the player pressed that button looking at the
   * screen, where the snackbar already shows the move.
   */
  ownMove: string | null;
  /**
   * Bumps once per opponent move to read aloud: the AI's reply, a puzzle's
   * answering move, the other side's move a recalled game plays by itself.
   */
  opponentMoveSignal: number;
  /** The opponent's latest move, in SAN. */
  opponentMove: string | null;
};

type MoveInput = {
  /** Spread onto `MoveInputDock`. Includes its `ref`. */
  dock: ComponentProps<typeof MoveInputDock>;
  /** Empties the field (the snackbar's "Edit", a hint that moved on). */
  clear: () => void;
  /** Whether any sheet the dock opened is up (help, practice, settings). */
  sheetOpen: boolean;
};

/**
 * Move Input (指し手入力): everything behind a screen's `MoveInputDock`,
 * so that every screen where the player enters a move gets the same keypad,
 * voice and settings, and a fix here reaches all of them.
 *
 * @description
 * The screen passes what only it knows: the position, whether a move may be
 * entered now, what to do with a move and whether it was taken, the moves
 * to read aloud, and its own dialogs (`suspended`). It places the dock
 * itself (`<MoveInputDock {...input.dock} />`), since where the dock sits is
 * its layout's call.
 *
 * The hook holds the rest: the voice settings and the dock's remembered
 * panel (closed, keypad or voice), both one for the whole app, so a player
 * who chose voice in one place starts listening in every other; whether
 * this device can use voice, and the fall-back to the keypad where it
 * cannot; the voice panel's listening and reading aloud; the microphone's
 * pause while the voice help, its practice or the voice settings are up
 * (a player reading an example aloud would play it); and opening the system
 * settings where the microphone was refused.
 *
 * Not a component of its own: the screen needs `clear` (its snackbar's
 * "Edit") and `sheetOpen` (a game keeps a shake from opening a dialog over
 * the dock's sheets), and places the dock where its layout wants it.
 *
 * Voice is open only while this screen is focused (`useIsFocused`). Screens
 * stack in one session: a recalled game opens over the game against the AI,
 * and both have a dock. With both listening, the two would share the one
 * recognizer, and the game underneath would play a move said to the recall
 * on top.
 */
export function useMoveInput({
  fen,
  enabled,
  suspended = false,
  onSubmit,
  onEdit,
  ply,
  ownMove,
  opponentMoveSignal,
  opponentMove,
}: Options): MoveInput {
  const focused = useIsFocused();
  const ref = useRef<ButtonInputHandle>(null);
  const { settings: voiceSettings, updateSettings: updateVoiceSettings } =
    useVoiceInputSettings();
  const {
    settings: dockSettings,
    updateSettings: updateDockSettings,
    isLoaded: dockLoaded,
  } = useInputDockMode();
  // Where voice cannot be used, the dock shows why in place of the voice
  // panel and remembers the keypad instead.
  const availability = useVoiceAvailability();
  const fallback = useDockVoiceFallback({
    loaded: dockLoaded,
    storedMode: dockSettings.mode,
    storeMode: (mode) => updateDockSettings({ mode }),
    availability,
  });
  // The voice help, its practice or the voice settings: the dock tells of
  // them through a state setter, a stable reference, since its effect
  // reports again whenever the callback changes.
  const [voiceHelpOpen, setVoiceHelpOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  // The screen's callbacks, called through a ref so that what the dock and
  // the voice panel are handed keeps its identity whatever the screen
  // passes. A screen's submit closes over its session and is a new function
  // after every move, often on every render; the voice panel's listening is
  // keyed on its callbacks, so handed those it would close and reopen the
  // microphone with each render. Asking every screen to wrap its callbacks
  // in `useCallback` instead would leave that to be forgotten in the next
  // one, where it shows only as a microphone that stutters on a device.
  const latest = useRef({ onSubmit, onEdit });
  useEffect(() => {
    latest.current = { onSubmit, onEdit };
  });
  const submitSpoken = useCallback(
    (san: AlgebraicNotation) => latest.current.onSubmit(san, "voice"),
    [],
  );
  const submitTyped = useCallback((move: AlgebraicNotation) => {
    latest.current.onSubmit(move, "typed");
  }, []);
  const edit = useCallback(() => latest.current.onEdit?.(), []);
  const putHeardMove = useCallback(
    (san: AlgebraicNotation) => {
      edit();
      ref.current?.setInput(san);
    },
    [edit],
  );

  const voice = useVoicePanel({
    // Until the stored mode is read, so a player who left the keypad open
    // is never listened to; never where voice turned out unusable; never
    // while another screen of the session is in front.
    open:
      focused &&
      availability.kind === "available" &&
      dockLoaded &&
      dockSettings.mode === "voice",
    fen,
    enabled,
    suspended: suspended || voiceHelpOpen,
    autoSubmit: voiceSettings.autoSubmit,
    speakOwnMoves: voiceSettings.speakOwnMoves,
    spokenGuidance: voiceSettings.spokenGuidance,
    speakAiMoves: voiceSettings.speakAiMoves,
    ply,
    ownMove,
    aiMoveSignal: opponentMoveSignal,
    aiMove: opponentMove,
    onMove: submitSpoken,
    onHeardMove: putHeardMove,
    onUnavailable: reportVoiceUnavailable,
  });

  const clear = useCallback(() => ref.current?.clear(), []);

  return {
    dock: {
      ref,
      fen,
      onSubmit: submitTyped,
      onEdit: edit,
      disabled: !enabled,
      mode: fallback.mode,
      onModeChange: fallback.changeMode,
      voice:
        availability.kind === "available" && voice.available
          ? {
              status: voice.status,
              listening: voice.listening,
              subscribeVolume: voice.subscribeVolume,
              onToggleMicrophone: voice.toggleMicrophone,
              onHelpOpenChange: setVoiceHelpOpen,
              settings: voiceSettings,
              onSettingsChange: updateVoiceSettings,
              onOpenSystemSettings: () => void Linking.openSettings(),
            }
          : undefined,
      voiceUnavailable:
        availability.kind === "unavailable"
          ? { reason: availability.reason, onRetry: fallback.retry }
          : undefined,
      onSheetOpenChange: setSheetOpen,
    },
    clear,
    sheetOpen,
  };
}
