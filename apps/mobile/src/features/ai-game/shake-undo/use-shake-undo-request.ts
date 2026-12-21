/**
 * Shake to take back (シェイクで待った): what a shake does in an AI game.
 *
 * A shake asks; it never takes back by itself. It opens the same take-back
 * confirmation the game's menu opens, because a take-back is logged in the
 * game record and so is confirmed before it happens, and because a shake can
 * be misread (a bump, a step while walking): a confirmation that was not
 * meant is dismissed with Cancel. iOS's own Shake to Undo asks first in the
 * same way.
 *
 * A shake while the AI is thinking is held, not dropped. The moment a player
 * notices a misheard move is right after it was played, and that is exactly
 * when a take-back is not yet possible (the AI is still choosing its reply,
 * and a take-back removes both moves). Ignoring the shake there would make
 * the gesture fail in the very case it exists for. The held shake opens the
 * confirmation once, as soon as the reply lands and the take-back becomes
 * possible; it is let go without opening anything when the game ends, the
 * AI's move fails, or the screen stops listening (the setting was turned
 * off, the player left the screen, a sheet or dialog opened over it).
 *
 * When there is nothing to take back (before the first two moves, after the
 * game ended, while the AI's failed move waits for a retry) a shake does
 * nothing at all: no notice, no vibration. There is nothing to undo, and a
 * notice for every misread jolt while walking would only be noise.
 */
import { useEffect, useRef } from "react";

import { useShakeGesture } from "./use-shake-gesture";

export type UseShakeUndoRequestOptions = {
  /**
   * Whether shakes are read at all: the setting is on, the game screen is
   * in front, the game is in progress, and nothing modal is open over it.
   */
  listening: boolean;
  /** Whether a take-back is possible right now (`game.canUndo`). */
  canUndo: boolean;
  /** The player has moved and the AI's reply has not landed yet. */
  awaitingReply: boolean;
  /** Opens the take-back confirmation. */
  onRequest: () => void;
};

/**
 * Turns a shake into a request for the take-back confirmation: at once when
 * a take-back is possible, after the AI's reply when it is thinking, and not
 * at all otherwise. The held shake lives here, so the screen only wires its
 * state in.
 */
export function useShakeUndoRequest({
  listening,
  canUndo,
  awaitingReply,
  onRequest,
}: UseShakeUndoRequestOptions): void {
  const onRequestRef = useRef(onRequest);
  useEffect(() => {
    onRequestRef.current = onRequest;
  });

  // A ref, not state: holding a shake changes nothing on screen, and the
  // effect below sees it on the next change of the game's state.
  const pendingRef = useRef(false);

  useShakeGesture({
    enabled: listening,
    onShake: () => {
      if (canUndo) {
        pendingRef.current = false;
        onRequestRef.current();
      } else if (awaitingReply) {
        pendingRef.current = true;
      }
    },
  });

  useEffect(() => {
    if (!pendingRef.current) return;
    if (!listening || (!canUndo && !awaitingReply)) {
      pendingRef.current = false;
      return;
    }
    if (canUndo) {
      pendingRef.current = false;
      onRequestRef.current();
    }
  }, [listening, canUndo, awaitingReply]);
}
