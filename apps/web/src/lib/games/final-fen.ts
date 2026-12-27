import { replayMoves } from '@blindfold-chess/features/chess-core';

/**
 * The position after the last of `moves`, or `undefined` when one of them
 * cannot be played. Shared by the home feed of the web and of the app, so
 * that both draw a published game with the same board.
 */
export function finalFenOf(game: {
  moves: string[];
  startingFen: string | null;
}): string | undefined {
  try {
    const positions = replayMoves(game.moves, game.startingFen ?? undefined);
    // The replay stops at the first illegal move, and where it stopped is not
    // where the game ended.
    return positions.length === game.moves.length + 1 ? positions.at(-1)?.fen : undefined;
  } catch {
    // An invalid starting position.
    return undefined;
  }
}
