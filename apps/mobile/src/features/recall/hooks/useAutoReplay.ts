import { useCallback, useEffect, useState } from "react";

/**
 * The pace of the puzzle's solution replay (`SolutionReplay`), so the app's
 * two move-by-move playbacks feel the same: a beat before the first step,
 * then one move a second.
 */
export const PLAY_INITIAL_DELAY_MS = 500;
export const MOVE_INTERVAL_MS = 1000;

/**
 * The shown ply of a finished game's board, with timed playback on top of
 * the step buttons. `play` steps forward one move per interval until the
 * final position, starting from the beginning when the board is already
 * there; any manual `goTo` (a step button, a marker, a move) stops it, so
 * the board never moves on under a position the player picked.
 */
export function useAutoReplay(lastPly: number, initialPly = lastPly) {
  const [ply, setPly] = useState(initialPly);
  const [playing, setPlaying] = useState(false);
  // Whether the next step is the first of a run, which waits the shorter
  // lead-in beat rather than the full interval.
  const [firstStep, setFirstStep] = useState(false);

  useEffect(() => {
    if (!playing) return;
    if (ply >= lastPly) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
      setPlaying(false);
      return;
    }
    const timer = setTimeout(
      () => {
        setFirstStep(false);
        setPly((p) => Math.min(p + 1, lastPly));
      },
      firstStep ? PLAY_INITIAL_DELAY_MS : MOVE_INTERVAL_MS,
    );
    return () => clearTimeout(timer);
  }, [playing, ply, lastPly, firstStep]);

  const goTo = useCallback(
    (next: number) => {
      setPlaying(false);
      setPly(Math.max(0, Math.min(next, lastPly)));
    },
    [lastPly],
  );

  const togglePlay = useCallback(() => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (lastPly === 0) return;
    if (ply >= lastPly) setPly(0);
    setFirstStep(true);
    setPlaying(true);
  }, [playing, ply, lastPly]);

  return { ply: Math.min(ply, lastPly), playing, goTo, togglePlay };
}
