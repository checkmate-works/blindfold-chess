import type { FormattedPgnMove } from '@blindfold-chess/features/chess-core';
import { formatPgnToText } from '@blindfold-chess/features/chess-core/pgn-format';

/** How many move-pairs the generated fallback title shows before truncating. */
const FALLBACK_PAIRS = 2;

/**
 * The first `pairs` move-pairs of a line as text ("1. Nf3 d5 2. g3 c5 …"),
 * with an ellipsis when more follow. A line that starts with Black reads
 * "1... d5", so its first move is not taken for White's.
 */
export function lineMovesPreview(formatted: FormattedPgnMove[], pairs: number): string {
  const text = formatPgnToText(formatted.slice(0, pairs));
  return formatted.length > pairs ? `${text} …` : text;
}

/**
 * Default title for an unnamed line: its opening move-pairs ("1. d4 d5 2.
 * c4 …") rather than a purely numeric "Line N" that says nothing about the
 * line itself — used everywhere a line's `name` is null (the sidebar list,
 * the line detail page, its edit page's breadcrumb). `numericFallback` is
 * the ultimate fallback for the one case a line has no moves to show
 * (shouldn't normally happen — a line's whole point is its moves).
 */
export function lineFallbackTitle(formatted: FormattedPgnMove[], numericFallback: string): string {
  if (formatted.length === 0) return numericFallback;
  return lineMovesPreview(formatted, FALLBACK_PAIRS);
}
