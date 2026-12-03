import { generatePgn } from '@blindfold-chess/features/chess-core';

/**
 * The PGN of a move list that has already been replayed on a board — the
 * output of `parsePgnTree` + `enumerateLines`, or of `replayRepertoireLine`.
 *
 * `generatePgn` returns its failure as a value because for most callers a
 * game that no longer replays is an ordinary outcome. Here it is not: these
 * moves were legal a moment ago, so a failure means the parser and the
 * serializer disagree about the rules. That is a bug to surface, not a state
 * to render, and it throws.
 */
export function pgnOfLegalMoves(moves: readonly string[], startingFen?: string): string {
  const pgn = generatePgn(moves, startingFen);
  if (!pgn.ok) throw new Error('Invalid moves sequence', { cause: pgn.error });
  return pgn.value;
}
