import type { DisplayPieceType } from '@blindfold-chess/features/common';
import {
  LEGAL_MOVES_PIECE_OF,
  LEGAL_MOVES_PIECE_SELECTIONS,
} from '@blindfold-chess/features/legal-moves';

/**
 * Shared chess piece name/code mapping constants.
 *
 * Converts between short piece codes (k, q, r, b, n) and full piece names
 * (king, queen, rook, bishop, knight). The names and their codes are not
 * written here: they are the legal-moves selections and their piece table
 * from `@blindfold-chess/features/legal-moves`, the one definition both apps
 * read, so this module can only add the web's own spellings on top.
 */

/**
 * The pieces a drill can be about: every piece but the pawn. The same set
 * `@blindfold-chess/features` names `DisplayPieceType`, so a piece added or
 * removed there is a type error here rather than a silent fork.
 */
export type PieceShortCode = DisplayPieceType;

/**
 * {@link PieceShortCode} as the selector offers it, strongest first. The
 * order is this app's own (the features package lists the same set in glyph
 * order), so the array stays local and is only checked against the type.
 */
export const PIECE_TYPES = ['k', 'q', 'r', 'b', 'n'] as const satisfies readonly PieceShortCode[];

/**
 * Piece full names used as leaderboard keys in DB, and as the legal-moves
 * `piece` query parameter. `random` is the mixed-piece session.
 *
 * The legal-moves selections themselves, not a copy: the leaderboard keys
 * the web reads and the ones the server's challenge writes are one list.
 */
export const PIECE_FULL_NAMES = LEGAL_MOVES_PIECE_SELECTIONS;

export type PieceFullName = (typeof PIECE_FULL_NAMES)[number];

/**
 * Map from full piece name to short piece code. `random` names no piece in
 * the shared table; the web's URL parameters spell it `'random'`.
 */
export const PIECE_NAME_TO_SHORT = Object.fromEntries(
  PIECE_FULL_NAMES.map((name) => [name, LEGAL_MOVES_PIECE_OF[name] ?? 'random'])
) as Record<PieceFullName, PieceShortCode | 'random'>;

/** Map from short piece code to full piece name: the inverse of the shared table. */
export const PIECE_SHORT_TO_NAME = Object.fromEntries(
  PIECE_FULL_NAMES.flatMap((name) => {
    const code = LEGAL_MOVES_PIECE_OF[name];
    return code === null ? [] : [[code, name]];
  })
) as Record<PieceShortCode, string>;
