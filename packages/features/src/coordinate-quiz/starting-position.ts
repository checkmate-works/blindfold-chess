import type { PieceColor, PieceType, Square } from "@blindfold-chess/types";

import { STARTING_FEN, fenToPlacements } from "../chess-core/fen-pure";

/** A piece of the starting position, as the boards' piece icon takes it. */
export type StartingPiece = {
  type: PieceType;
  color: PieceColor;
};

/**
 * The piece each square holds before the first move ("e1" → the white king);
 * the 32 squares of ranks 3 to 6 have no entry.
 *
 * The training boards of both apps draw it faintly behind the quiz when the
 * player turns "Show starting position" on: a beginner who knows where the
 * pieces start can then tie a coordinate to a piece they recognise. It is
 * keyed by square, so a board turned to Black needs nothing more than the
 * lookup it already does per square.
 *
 * Only training reads it. With the pieces on the board, the 32 squares of
 * ranks 1, 2, 7 and 8 can be answered from piece memory alone, so a ranked
 * challenge run must never show them.
 */
export const STARTING_POSITION_PIECES: Readonly<
  Partial<Record<Square, StartingPiece>>
> = Object.fromEntries(
  fenToPlacements(STARTING_FEN).map(({ square, type, color }) => [
    square,
    { type, color },
  ]),
);
