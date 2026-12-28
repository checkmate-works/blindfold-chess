import type { PieceType } from "./types";

/**
 * What a legal-moves challenge is played with: one named piece, or `random`
 * for every piece mixed. These strings are also the leaderboard keys.
 */
export const LEGAL_MOVES_PIECE_SELECTIONS = [
  "king",
  "queen",
  "rook",
  "bishop",
  "knight",
  "random",
] as const;

export type LegalMovesPieceSelection =
  (typeof LEGAL_MOVES_PIECE_SELECTIONS)[number];

/**
 * The one piece each selection names, or `null` for `random`, which names
 * none.
 *
 * This is the single table from a selection (and so a leaderboard key) to a
 * piece code. The selections are a key space stored in the database and
 * read by both apps: the web's leaderboard icons and URL parameters, and the
 * mobile app's piece pickers on My Records and the legal-moves setup, all
 * draw the piece for a key from here. It lives in this package rather than
 * in either app because only a shared package is visible to both; when each
 * app kept its own copy of the table, the copies were free to drift from
 * {@link LEGAL_MOVES_PIECE_SELECTIONS} and from each other.
 *
 * Callers that hold an arbitrary leaderboard key (a `string`, not a
 * {@link LegalMovesPieceSelection}) get `undefined` for a key that is not a
 * selection, which is how they tell "no piece icon" apart.
 */
export const LEGAL_MOVES_PIECE_OF: Readonly<
  Record<LegalMovesPieceSelection, PieceType | null>
> = {
  king: "k",
  queen: "q",
  rook: "r",
  bishop: "b",
  knight: "n",
  random: null,
};
