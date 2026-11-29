import {
  DEFAULT_MEMORIZE_SECONDS,
  MAX_MEMORIZE_SECONDS,
  MEMORIZE_SECONDS_STEP,
  MIN_MEMORIZE_SECONDS,
} from '@blindfold-chess/features/position-memory';

/**
 * Shared session configuration constants for the position-memory feature.
 *
 * The time limit range is referenced by the single-position start form
 * (`[id]/page.tsx` → `PositionStartForm`), the defaults seed the stored
 * preferences it edits (`use-position-memory-settings.ts`), and the
 * single-position session entry (`[id]/session/page.tsx`) clamps against the
 * same range, so they live in one place. The range itself is shared with
 * mobile's memorising-time sheet.
 */
export const MIN_TIME_LIMIT = MIN_MEMORIZE_SECONDS;
export const MAX_TIME_LIMIT = MAX_MEMORIZE_SECONDS;
export const TIME_LIMIT_STEP = MEMORIZE_SECONDS_STEP;
export const DEFAULT_TIME_LIMIT = DEFAULT_MEMORIZE_SECONDS;

/**
 * The user can choose how the position is presented during the memorize phase:
 * - `board`: render the chess board (default)
 * - `text`: render the algebraic piece list (e.g. "White Pieces: Kh4 g2 h3")
 */
export type DisplayMode = 'board' | 'text';
export const DEFAULT_DISPLAY_MODE: DisplayMode = 'board';

export function parseDisplayMode(value: unknown): DisplayMode {
  return value === 'text' ? 'text' : 'board';
}

/**
 * Clamp an arbitrary value into the valid time-limit range.
 *
 * Accepts unknown input (as comes from URL search params) and falls back to
 * {@link DEFAULT_TIME_LIMIT} by default, or to `opts.fallback` when provided.
 * The fallback override exists because the multi-problem session page uses a
 * different default (10 seconds) than the single-position start form (30).
 */
export function clampTimeLimit(value: unknown, opts?: { fallback?: number }): number {
  const fallback = opts?.fallback ?? DEFAULT_TIME_LIMIT;
  const num = typeof value === 'string' ? parseInt(value, 10) : NaN;
  if (Number.isNaN(num)) return fallback;
  return Math.max(MIN_TIME_LIMIT, Math.min(MAX_TIME_LIMIT, num));
}
