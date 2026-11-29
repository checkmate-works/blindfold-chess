import type { SquareStatus } from '@blindfold-chess/features/common';

/**
 * The colours a position-recreation result reads in, one per square status,
 * shared by the board overlay and every progress bar and legend so the two
 * always say the same thing: a square drawn red on the board is one of the
 * bar's "incorrect" pieces, a yellow one a "missing" piece, and so on.
 *
 * Extra pieces (a piece on a square empty in the original) have a colour of
 * their own rather than the wrong piece's red. They are not one of the
 * original's pieces, so the bar, which splits those, has no segment for
 * them; drawn red they looked like wrong pieces the bar did not count. Their
 * colour is on the swatch of the extra-pieces line under the bar.
 *
 * The overlay tints are fixed Tailwind colours rather than theme tokens: they
 * sit over the board's own squares, whose colours come from the board theme.
 * The bar's correct and incorrect stay on the theme's `success` /
 * `destructive`, which the red and green tints already read as.
 */
export const RECREATION_OVERLAY: Record<SquareStatus, string> = {
  correct: 'bg-green-500/40',
  incorrect: 'bg-red-500/50',
  missing: 'bg-yellow-500/40',
  extra: 'bg-violet-500/45',
};

/** Fill and ink of the bar's missing segment: the overlay's yellow at full strength. */
export const MISSING_BAR_COLOR = 'bg-yellow-500';
export const MISSING_BAR_TEXT = 'text-yellow-950';

/** Swatch of the extra-pieces line: the overlay's violet at full strength. */
export const EXTRA_SWATCH_COLOR = 'bg-violet-500';
