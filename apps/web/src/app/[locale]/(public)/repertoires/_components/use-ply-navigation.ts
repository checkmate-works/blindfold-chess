'use client';

import { useState } from 'react';

import { usePlyKeyboardNav } from '@/lib/board/use-ply-keyboard-nav';

/**
 * The focused-ply state of a repertoire line board: which ply is shown, the
 * ←/→ key bindings, and the props the « ‹ › » stepper (`MoveNavigationRow`)
 * needs.
 *
 * `ply` is clamped to `maxPly` on every render, so a line that shrinks under
 * the reader (another line is selected, or the line is edited) cannot leave
 * the board pointing past its last position. `setPly` stores the raw value:
 * callers jump to a ply they computed (`position + 1` from the move list) and
 * the clamp applies when it is read.
 */
export function usePlyNavigation(maxPly: number, initialPly = 0) {
  const [rawPly, setPly] = useState(Math.min(Math.max(initialPly, 0), maxPly));

  usePlyKeyboardNav({
    onPrev: () => setPly((p) => Math.max(0, p - 1)),
    onNext: () => setPly((p) => Math.min(maxPly, p + 1)),
  });

  const ply = Math.min(rawPly, maxPly);

  return {
    ply,
    setPly,
    navigationProps: {
      onNavigateToStart: () => setPly(0),
      onNavigatePrevious: () => setPly(Math.max(0, ply - 1)),
      onNavigateNext: () => setPly(Math.min(maxPly, ply + 1)),
      onNavigateToEnd: () => setPly(maxPly),
      isPreviousDisabled: ply === 0,
      isNextDisabled: ply === maxPly,
    },
  };
}
