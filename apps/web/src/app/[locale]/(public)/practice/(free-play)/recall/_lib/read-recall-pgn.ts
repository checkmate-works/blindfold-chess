import { parsePgnWithFen } from '@blindfold-chess/features/chess-core';
import type { AlgebraicNotation } from '@blindfold-chess/types';

/**
 * Reads the game of a recall link that carries only a PGN (`?pgn=`): one
 * written by hand, or kept from before links listed their moves. Null when it
 * does not parse or has no move to recall.
 *
 * A link may name the position its moves start from beside the PGN (`?fen=`)
 * instead of in it. The PGN's own `[FEN]` header wins, since its moves were
 * written from there.
 */
export function readRecallPgn(
  pgn: string,
  fen: string | undefined
): { moves: AlgebraicNotation[]; startingFen?: string } | null {
  const text = pgn.trim();
  const parsed = parsePgnWithFen(
    fen && !/\[FEN\s/.test(text)
      ? `[SetUp "1"]\n[FEN "${fen}"]\n${text.startsWith('[') ? '' : '\n'}${text}`
      : text
  );
  return parsed.ok && parsed.value.moves.length > 0 ? parsed.value : null;
}
