import {
  decodeFenFromBase64Url,
  isBlackToMoveFromFen,
  validateFenFormat,
} from '@blindfold-chess/features/chess-core/fen';

import type { PositionData } from './types';

/**
 * Resolve a `custom/<token>` instant-problem URL segment into the position
 * data the session needs.
 *
 * The token is a Base64URL-encoded FEN (see {@link encodeFenToBase64Url}). We
 * decode it (which refuses an over-long token), then run the chess.js-free
 * {@link validateFenFormat}, which intentionally accepts kingless or otherwise
 * illegal but structurally valid positions, matching the existing custom-FEN
 * session flow. Returns null for any malformed input so callers can
 * `notFound()`.
 */
export function resolveCustomProblem(token: string): PositionData | null {
  const fen = decodeFenFromBase64Url(token);
  if (!fen || !validateFenFormat(fen)) return null;

  return { fen, isBlackToMove: isBlackToMoveFromFen(fen) };
}
