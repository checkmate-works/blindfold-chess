'use client';

import type { NotationChar } from '@blindfold-chess/features/ai-game/notation-input';

import { useKeypadKeys } from '@/app/[locale]/_hooks/use-keypad-keys';

/**
 * Physical-keyboard input for the play screen's notation keypad
 * (`ButtonInput`), as `useAlgebraicKeyboardInput` is for the practice
 * screens. What is let through and how Enter is scoped are
 * {@link useKeypadKeys}'s.
 *
 * Accepted keys are exactly the {@link NotationChar} set — uppercase piece
 * letters (`K`/`Q`/`R`/`B`/`N`), lowercase files (`a`-`h`), ranks (`1`-`8`),
 * and the symbols `x` `+` `=` `#` — plus `Backspace` and `Enter` (submit).
 * Following SAN, case disambiguates the `b` collision: `Shift+b` is the
 * bishop, plain `b` the file — which is why this hook allows Shift (uppercase
 * letters and `+`/`#` are shifted keystrokes). Castling has no
 * single-character key and remains click-only.
 *
 * Mounting is already scoped to the button input mode because
 * `MoveInputPanel` renders input modes exclusively.
 */
type UseNotationKeyboardInputOptions = {
  /** Called with the typed character when it is a valid {@link NotationChar}. */
  onChar: (char: NotationChar) => void;
  onBackspace: () => void;
  /** Called on `Enter`, whether or not a move is complete. */
  onSubmit: () => void;
  /** The keypad card element; bounds Enter handling when focus is inside it. */
  containerRef: React.RefObject<HTMLElement | null>;
  enabled: boolean;
};

const NOTATION_KEYS: ReadonlySet<NotationChar> = new Set([
  'K',
  'Q',
  'R',
  'B',
  'N',
  'a',
  'b',
  'c',
  'd',
  'e',
  'f',
  'g',
  'h',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  'x',
  '+',
  '=',
  '#',
]);

export function useNotationKeyboardInput({
  onChar,
  onSubmit,
  ...rest
}: UseNotationKeyboardInputOptions) {
  useKeypadKeys({
    ...rest,
    keys: NOTATION_KEYS,
    onKey: onChar,
    onEnter: onSubmit,
    allowShift: true,
  });
}
