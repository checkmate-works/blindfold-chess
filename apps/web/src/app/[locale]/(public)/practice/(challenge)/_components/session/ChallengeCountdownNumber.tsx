type Props = {
  /** Seconds left, `0` for the "START!" beat. */
  countdown: number;
  /**
   * Font size, and any spacing the slot needs. Each module sizes the count to
   * the question it stands in for, so the slot keeps its height when the first
   * question replaces it.
   */
  className?: string;
};

/**
 * The "3 · 2 · 1 · START!" count drawn in the slot where a text question is
 * about to appear (the square name, the question sentence, the problem row),
 * rather than over the whole session.
 *
 * While it shows, the caller renders no question at all: the count replaces
 * it, so there is nothing behind it to hide and the clock, lives, answer pad
 * and score stay legible around it. Modules whose question is a board use
 * `ChallengeCountdownOverlay` over the board instead.
 *
 * Keyed by the count so each beat mounts afresh and replays its zoom-in.
 */
export function ChallengeCountdownNumber({ countdown, className = 'text-6xl' }: Props) {
  return (
    <span
      key={countdown}
      className={`block font-black text-primary tabular-nums select-none animate-in zoom-in duration-300 ${className}`}
      data-testid="countdown"
      aria-live="polite"
    >
      {countdown > 0 ? countdown : 'START!'}
    </span>
  );
}
