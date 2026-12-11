'use client';

import type { ReactNode } from 'react';

import { ChallengePauseOverlay } from './ChallengePauseOverlay';

type Props = {
  isPaused: boolean;
  /** Resume handler, forwarded to the pause curtain's button. */
  onTogglePause?: () => void;
  /**
   * Layout classes for the veiled region — padding, text alignment, vertical
   * rhythm. Every module tunes these against its own content, so the veil
   * ships none of its own beyond the positioning context.
   *
   * Include vertical padding: `overflow-hidden` clips the blur halo, so
   * content flush against the top or bottom edge gets its halo sliced off and
   * the rounded corners of the curtain bite into it.
   */
  className?: string;
  children: ReactNode;
};

/**
 * The positioning context plus pause curtain shared by every challenge-mode
 * session: the curtain with its resume button, and the blur applied to
 * whatever sits underneath it while paused.
 *
 * All seven sessions had hand-rolled this structure and the copies had
 * drifted badly — three different blur treatments (`blur-sm`,
 * `blur-md grayscale opacity-50 pointer-events-none`, none at all) and two of
 * them with no padding at all. Consolidating them here is what makes the
 * invariants below enforceable in one place.
 *
 * @design **Pause veils the whole session; the countdown veils nothing.** A
 * stopped timer over a readable question is free study time, so the pause
 * curtain must leave the question unrecoverable: `blur-md grayscale
 * opacity-50` clears that bar — the 60px question glyph reduces to a smudge
 * with no character shapes left at 3× magnification. Weakening any one of the
 * three (notably to a bare `blur-xs`, which was tried) puts it back on screen.
 * The pre-run countdown is different: the question is not rendered at all
 * until it ends — the count stands in the question's slot
 * (`ChallengeCountdownNumber`) or over the board (`ChallengeCountdownOverlay`)
 * — so the clock, lives, answer pad and score stay legible around it. It used
 * to share this veil, which blurred the whole session for three seconds to
 * hide one line.
 *
 * @design **The veil never animates.** `BoardOverlay` mounts and unmounts in a
 * single frame, so a `transition` on the blur would keep resolving for 300ms
 * after the curtain had already vanished — measured as blur(8px) → none over
 * frames 3966–4280ms while the dark wash disappeared at 3966ms alone. That
 * trailing Gaussian is what reads as "the content settled into place"; it is
 * not a layout shift (the boxes are identical to the pixel across the
 * transition) but it is indistinguishable from one. Curtain and blur change
 * in the same frame. Keep it that way: re-adding `transition-all`
 * reintroduces the exact symptom.
 *
 * @design **The quit control belongs OUTSIDE this veil.** In a session that
 * can be paused (training; a challenge run cannot), `useQuitConfirm` pauses
 * it and opens its modal, so quitting is reachable *from* the paused state —
 * a user who paused first and then decided to stop needs that link legible
 * and clickable. `pointer-events-none` on the pause veil would
 * strand them behind the curtain with only "resume" available. The score
 * counter has no such constraint and belongs inside, where it matches the
 * curtain's extent.
 */
export function ChallengeSessionVeil({ isPaused, onTogglePause, className = '', children }: Props) {
  const veilClass = isPaused ? 'blur-md grayscale opacity-50 pointer-events-none' : '';

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <ChallengePauseOverlay isPaused={isPaused} onTogglePause={onTogglePause} />

      <div className={veilClass}>{children}</div>
    </div>
  );
}
