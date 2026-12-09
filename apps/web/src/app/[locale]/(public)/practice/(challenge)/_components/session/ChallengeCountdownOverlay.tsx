import { BoardOverlay } from '@/app/_components';

type Props = {
  /** Seconds left, `0` for the "START!" beat, `null` when not counting down. */
  countdown: number | null;
  /** Passed through to {@link BoardOverlay} for boards that go flush-edge. */
  rounded?: string;
};

/**
 * The "3 · 2 · 1 · START!" curtain over the board of a module whose question
 * is asked on a board (coordinate quiz, quadrants). Place it inside a
 * `relative` wrapper the board fills, so it covers the board and nothing else.
 * Hidden (renders nothing) unless a countdown is running.
 *
 * Text questions show the count in the question's own slot instead
 * (`ChallengeCountdownNumber`).
 *
 * @design **The curtain hides nothing; the caller does.** The board under it
 * carries no answer by itself: what would — the side to move, the target
 * square's name, the board's coordinates — is left out by the caller until the
 * count ends. So the curtain is only a wash for the number to read against,
 * with no backdrop blur and no blur on the board beneath. A board whose
 * question did live in its pixels would need the caller to withhold it the
 * same way, not a stronger curtain.
 */
export function ChallengeCountdownOverlay({ countdown, rounded }: Props) {
  return (
    <BoardOverlay isVisible={countdown !== null} rounded={rounded} data-testid="countdown-overlay">
      <span
        key={countdown ?? undefined}
        className="text-8xl font-black text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.3)] dark:drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] animate-in zoom-in duration-300"
        aria-live="polite"
      >
        {countdown !== null && (countdown > 0 ? countdown : 'START!')}
      </span>
    </BoardOverlay>
  );
}
