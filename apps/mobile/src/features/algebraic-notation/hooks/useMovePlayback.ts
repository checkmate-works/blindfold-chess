import { useCallback, useEffect, useState } from "react";

/**
 * Where the question's move stands on its board: `ready` (the position
 * before the move, under the play button), `moving` (play was pressed; the
 * position before the move stays for a beat) or `played` (the position
 * after it).
 */
export type MovePlaybackPhase = "ready" | "moving" | "played";

/** How long the position before the move shows once play is pressed. */
const MOVE_DELAY_MS = 500;

/**
 * The playback of one question's move, for the session's board
 * (`MoveBoard`) and the replay link under it (`MoveReplayLink`).
 *
 * "Moving" keeps the position before the move for a beat after the press,
 * since the play button lifting and the move landing at once would hide
 * which piece went. A new `questionId` starts over at `ready`.
 *
 * The phase is kept by the session's screen rather than by the board: the
 * board and the link are drawn in different parts of the session's frame,
 * and the frame draws the board anew when the window turns, which must not
 * put the play button back over a move the player has already seen.
 */
export function useMovePlayback(questionId: number): {
  phase: MovePlaybackPhase;
  play: () => void;
} {
  const [state, setState] = useState<{
    questionId: number;
    phase: MovePlaybackPhase;
  }>({ questionId, phase: "ready" });
  const phase = state.questionId === questionId ? state.phase : "ready";

  useEffect(() => {
    if (phase !== "moving") return;
    const timer = setTimeout(
      () => setState({ questionId, phase: "played" }),
      MOVE_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [phase, questionId]);

  const play = useCallback(
    () => setState({ questionId, phase: "moving" }),
    [questionId],
  );

  return { phase, play };
}
