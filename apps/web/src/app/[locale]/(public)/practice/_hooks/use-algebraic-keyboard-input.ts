'use client';

import { FILES, RANKS } from '@blindfold-chess/types';

import { useKeypadKeys } from '@/app/[locale]/_hooks/use-keypad-keys';

/**
 * Keyboard input for a coordinate-entry practice screen (the diagonal quiz's
 * keypad, for one), driving the same handlers as its buttons: lowercase file
 * letters (`a`-`h`), rank digits (`1`-`8`), `Backspace` and, when `onEnter`
 * is given, `Enter`. Uppercase letters are not taken. What is let through and
 * how Enter is scoped are {@link useKeypadKeys}'s.
 *
 * A screen whose answer is complete as soon as the last character is typed
 * (diagonal quiz, board symmetry) has nothing to confirm, so it leaves
 * `onEnter` out and Enter falls through untouched. A screen with a submit
 * button passes it, so a keyboard user does not have to reach for the mouse.
 */
type UseAlgebraicKeyboardInputOptions = {
  /** Called with the pressed letter when the user types `a`..`h` (lowercase only). */
  onFile: (file: string) => void;
  /** Called with the pressed digit when the user types `1`..`8`. */
  onRank: (rank: string) => void;
  onBackspace: () => void;
  onEnter?: () => void;
  containerRef?: React.RefObject<HTMLElement | null>;
  enabled: boolean;
};

const FILE_KEYS = new Set<string>(FILES);
const SQUARE_KEYS = new Set<string>([...FILES, ...RANKS]);

export function useAlgebraicKeyboardInput({
  onFile,
  onRank,
  ...rest
}: UseAlgebraicKeyboardInputOptions) {
  useKeypadKeys({
    ...rest,
    keys: SQUARE_KEYS,
    onKey: (key) => (FILE_KEYS.has(key) ? onFile(key) : onRank(key)),
  });
}
