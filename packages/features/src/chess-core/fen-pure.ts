/**
 * FEN helpers that do NOT depend on `chess.js`.
 *
 * The chess.js-dependent counterparts live in `./fen-chess.ts`. Both files are
 * re-exported from `./fen.ts` so the chess-core barrel (`./index.ts`) stays
 * byte-for-byte compatible with existing callers.
 *
 * Consumers that import from `@blindfold-chess/features/chess-core/fen` (the
 * subpath export wired via the package's `exports` field) receive ONLY this
 * file's contents, so they never pull `chess.js` into their bundle.
 *
 * If you add a new pure FEN helper, put it here. If you add a helper that
 * needs chess.js, put it in `fen-chess.ts` — do NOT import `chess.js` into
 * this file.
 */

export { decodeFenFromBase64Url, encodeFenToBase64Url } from "./fen-token";

/**
 * The standard chess starting position.
 *
 * Lives here rather than beside {@link getStartingFen} so a caller that only
 * needs the string — a placeholder, a "did this game start from the standard
 * position?" comparison, a test fixture — does not pull `chess.js` in with it.
 * That is why it had been hand-typed instead: two `lib/repertoires` modules
 * declared their own `STANDARD_FEN`, form placeholders spelled it out, and
 * twenty-three test files each opened with their own copy.
 *
 * `getStartingFen()` returns this, and `fen-chess.test.ts` pins it to
 * `chess.js`'s own `DEFAULT_POSITION`, so the two cannot drift.
 */
export const STARTING_FEN =
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** The piece-placement field of a board with nothing on it. */
export const EMPTY_PLACEMENT = "8/8/8/8/8/8/8/8";

/**
 * The FEN of a board with nothing on it, White to move: what a board editor
 * starts from and clears to, and what a picture of a bare board is drawn
 * from. It has no kings, so it fails a legal-position check; use it as a
 * known-good value rather than validating it.
 */
export const EMPTY_BOARD_FEN = `${EMPTY_PLACEMENT} w - - 0 1`;

/**
 * The first game offered to a newcomer: White's king and queen against the
 * lone black king, White to move.
 *
 * Three pieces are few enough to follow without looking at the board, so the
 * first game ends in a mate the player can actually find — a better first
 * success than holding all thirty-two pieces of the standard start in one's
 * head. The web's getting-started page ("try a simple position") and the
 * mobile onboarding chat (its recommended endgame start) both open this
 * position; it is defined once here so the two cannot drift apart.
 * Anything that classifies games by their start (e.g. whether a win counts
 * as a standard-start win) sees it as a custom position.
 */
export const GETTING_STARTED_ENDGAME_FEN = "6k1/8/8/3KQ3/8/8/8/8 w - - 0 1";

import type { PieceColor, PieceType } from "@blindfold-chess/types";

import { findPiecePlacementError } from "./piece-placement";
import { splitFenFields } from "./split-fen-fields";

/**
 * Parse FEN piece placement into a flat 64-element array of piece characters.
 * Index 0 = a8, index 1 = b8, ..., index 63 = h1.
 * Empty squares are represented as empty strings.
 * Only the piece placement part of the FEN is used (before the first space).
 */
export function fenToBoardFlat(fen: string): string[] {
  const piecePlacement = splitFenFields(fen)[0];
  const board: string[] = new Array(64).fill("");
  let squareIndex = 0;

  // The rank separators carry no information: eight ranks of eight squares
  // each already put every square at the right index, so `/` is just skipped.
  for (const char of piecePlacement) {
    if (/\d/.test(char)) {
      squareIndex += parseInt(char);
    } else if (char !== "/") {
      board[squareIndex] = char;
      squareIndex++;
    }
  }

  return board;
}

/** True when no square of `fen` holds a piece, as for an empty string. */
export function isBoardEmpty(fen: string): boolean {
  return fenToBoardFlat(fen).every((piece) => piece === "");
}

/** A piece read off a FEN, with the square it stands on. */
export type FenPlacement = {
  /** Algebraic square, e.g. `"e4"`. */
  square: string;
  type: PieceType;
  color: PieceColor;
};

/**
 * Read one FEN piece character. Upper case is White, lower case is Black;
 * anything that is not a piece letter (a digit, a `/`, junk) returns null.
 *
 * Every board renderer needs this and four of them had written their own —
 * with four different rejection styles (a regex on the lower-cased char, two
 * regexes, an `A`–`Z` range check, a Set membership test). They agreed, but
 * only by luck: the rule is "these six letters, case carries the colour", and
 * it belongs in one place.
 */
export function fenCharToPiece(
  ch: string,
): { type: PieceType; color: PieceColor } | null {
  const lower = ch.toLowerCase();
  if (!/^[kqrbnp]$/.test(lower)) return null;
  return { type: lower as PieceType, color: ch === lower ? "b" : "w" };
}

/**
 * Every piece in a FEN's placement field, with its square.
 *
 * Built on {@link fenToBoardFlat} so the rank/file scan — the `/` separators,
 * the run-length digits, rank 8 coming first — exists once. Callers that want
 * a different shape (a `Map` keyed by square, rows of characters) should map
 * over this or over `fenToBoardFlat` rather than re-walking the string.
 */
export function fenToPlacements(fen: string): FenPlacement[] {
  const placements: FenPlacement[] = [];

  fenToBoardFlat(fen).forEach((ch, index) => {
    const piece = fenCharToPiece(ch);
    if (!piece) return;
    placements.push({ square: boardIndexToSquare(index), ...piece });
  });

  return placements;
}

/**
 * The algebraic square at a flat board index, counted a8-first and rank by
 * rank — the order {@link fenToBoardFlat} returns.
 *
 * Worth naming because the opposite convention (a1-first, the one
 * `squareToRankIndex` uses) is equally plausible and the two differ by a
 * vertical flip, so getting it wrong returns a real square that is simply
 * the wrong one. Three places derived it independently.
 *
 * Assumes `0 <= index < 64`; outside that the result is not a square.
 */
export function boardIndexToSquare(index: number): string {
  const file = String.fromCharCode("a".charCodeAt(0) + (index % 8));
  const rank = 8 - Math.floor(index / 8);
  return `${file}${rank}`;
}

/**
 * Serialize a flat 64-element board (as produced by {@link fenToBoardFlat})
 * back into a FEN string.
 *
 * Index 0 = a8, index 63 = h1. Empty squares are represented by empty strings.
 *
 * By default, the returned FEN uses the neutral game-state suffix
 * `" w - - 0 1"`. If `options.preserveFrom` is provided and it is a full
 * six-field FEN, the side-to-move, castling, en passant, halfmove and fullmove
 * fields are copied from that FEN instead (useful for preserving turn info
 * while the piece placement is edited).
 */
export function boardFlatToFen(
  board: readonly string[],
  options: { preserveFrom?: string } = {},
): string {
  let placement = "";

  for (let rank = 0; rank < 8; rank++) {
    let emptyCount = 0;
    let rankFen = "";

    for (let file = 0; file < 8; file++) {
      const squareIndex = rank * 8 + file;
      const piece = board[squareIndex];

      if (!piece) {
        emptyCount++;
      } else {
        if (emptyCount > 0) {
          rankFen += emptyCount;
          emptyCount = 0;
        }
        rankFen += piece;
      }
    }

    if (emptyCount > 0) {
      rankFen += emptyCount;
    }

    placement += rankFen;
    if (rank < 7) {
      placement += "/";
    }
  }

  if (options.preserveFrom) {
    const parts = splitFenFields(options.preserveFrom);
    if (parts.length >= 6) {
      const gameStateInfo = parts.slice(1).join(" ");
      return placement + " " + gameStateInfo;
    }
  }

  return placement + " w - - 0 1";
}

/**
 * Shallow helper: returns `true` when the side-to-move field of a FEN is
 * black. Unlike {@link getTurnFromFen}, this does not throw on malformed
 * FENs — it simply falls back to `false` so UI code can use it safely in
 * places that tolerate invalid input (e.g. board thumbnails).
 */
export function isBlackToMoveFromFen(fen: string): boolean {
  return splitFenFields(fen)[1] === "b";
}

/**
 * Whether the opening that leads to `fen` is Black's: White is to move, so
 * Black's move completed it. Such an opening is shown from Black's side and
 * played on as Black.
 */
export function isBlackOpening(fen: string): boolean {
  return !isBlackToMoveFromFen(fen);
}

/**
 * Return `fen` with its side-to-move field set to `side`. The writing
 * counterpart of {@link isBlackToMoveFromFen}, and tolerant in the same way:
 * a FEN with fewer than the two leading fields (placement + side) comes back
 * unchanged rather than throwing.
 * Irregular spacing comes back as single spaces.
 */
export function withSideToMove(fen: string, side: PieceColor): string {
  const parts = splitFenFields(fen);
  if (parts.length < 2) return fen;
  parts[1] = side;
  return parts.join(" ");
}

/**
 * Fullmove-number field of a FEN. Like {@link isBlackToMoveFromFen} this is
 * the tolerant accessor: a missing or malformed field falls back to `1`, so
 * display code (move-number labels, replay indicators) can use it without a
 * separate validity check.
 */
export function fullmoveNumberFromFen(fen: string): number {
  return Number(splitFenFields(fen)[5]) || 1;
}

/**
 * The position-identity key: the first four FEN fields (placement, side to
 * move, castling rights, en-passant square), dropping the halfmove/fullmove
 * clocks. Two FENs that differ only in their clocks denote the same position
 * for repertoire purposes, so this is the canonical key used to dedupe
 * transpositions and to key position-scoped data (reviews, annotations).
 */
export function toPositionKey(fen: string): string {
  return splitFenFields(fen).slice(0, 4).join(" ");
}

/**
 * Side to move from a FEN's second field, without chess.js. Throws when the
 * FEN has fewer than six fields or the turn field is neither `w` nor `b`;
 * the rest of the FEN is not validated.
 */
export function getTurnFromFen(fen: string): PieceColor {
  const parts = splitFenFields(fen);
  if (parts.length < 6) {
    throw new Error("Invalid FEN: incomplete FEN string");
  }
  const turn = parts[1];
  if (turn !== "w" && turn !== "b") {
    throw new Error("Invalid FEN: invalid turn field");
  }
  return turn;
}

/**
 * Convert a FEN string to a Lichess analysis URL
 * @param fen - The FEN string representing the chess position
 * @returns The Lichess analysis URL compatible with both web and mobile app
 */
export function fenToLichessUrl(fen: string): string {
  // Lichess takes underscores in place of the spaces
  const encodedFen = splitFenFields(fen).join("_");
  return `https://lichess.org/analysis/${encodedFen}`;
}

/**
 * How many characters of the `/analysis/pgn/<pgn>` path Lichess reads; the
 * rest is silently dropped. Counted on the path as sent (percent-encoded),
 * which is the longer of the two forms, so staying under it is safe whether
 * Lichess measures before or after decoding.
 */
export const LICHESS_PGN_PATH_LIMIT = 5000;

/** A Lichess game-analysis URL and how much of the game it carries. */
export type LichessGameUrl = {
  url: string;
  /** How many of the given moves fit in the URL — all of them unless `truncated`. */
  includedMoves: number;
  /** True when the game was too long and only its first `includedMoves` were sent. */
  truncated: boolean;
};

/**
 * A Lichess analysis URL that loads a whole move sequence, opened at a chosen
 * point in it — the "step through the game" counterpart of
 * {@link fenToLichessUrl}, which loads one position with no history.
 *
 * Lichess's `/analysis/pgn/<pgn>` route URI-decodes the path, turns `_` and
 * `+` into spaces, keeps the first {@link LICHESS_PGN_PATH_LIMIT} characters,
 * and imports the result as PGN; the import reads the starting position from
 * a `[FEN "…"]` header when one is present. The page then opens at the ply
 * named by the URL hash (`#N`), counted the way its move tree counts plies:
 * from the start of a standard game, so a game set up at "move 12, black to
 * move" begins at ply 23, not 0.
 *
 * Check and mate markers are dropped from the SAN: Lichess would turn `+`
 * into a space anyway, and a literal `#` would end the path and start the
 * hash. The import does not need them to resolve a move.
 *
 * A game too long for the limit is cut at a move boundary rather than left
 * for Lichess to cut mid-SAN, and `plies` is clamped to what was sent, so the
 * page opens at the last move that made it into the URL.
 *
 * @param moves - SAN moves, played from `startingFen` (or the standard start).
 * @param options.startingFen - The position the moves start from; omitted or
 *   the standard start means no `[FEN]` header.
 * @param options.plies - How many of `moves` have been played at the position
 *   to open at: `0` is the starting position, `moves.length` the last one.
 *   Defaults to `moves.length`.
 */
export function movesToLichessUrl(
  moves: readonly string[],
  options: { startingFen?: string; plies?: number } = {},
): LichessGameUrl {
  const { startingFen } = options;
  const customStart = startingFen !== undefined && startingFen !== STARTING_FEN;

  // `encodeURIComponent` also escapes `/`, but FEN's rank separators read
  // better unescaped and the route captures the whole remaining path anyway.
  const encode = (text: string) =>
    encodeURIComponent(text).replace(/%20/g, "_").replace(/%2F/g, "/");

  const tokens = customStart ? [encode(`[FEN "${startingFen}"]`)] : [];
  let length = tokens.length > 0 ? tokens[0].length : 0;
  let includedMoves = 0;
  for (const san of moves) {
    const token = encode(san.replace(/[+#]/g, ""));
    const added = (tokens.length > 0 ? 1 : 0) + token.length;
    if (length + added > LICHESS_PGN_PATH_LIMIT) break;
    tokens.push(token);
    length += added;
    includedMoves++;
  }

  const plies = Math.min(
    Math.max(options.plies ?? moves.length, 0),
    includedMoves,
  );
  const startPly = customStart
    ? (fullmoveNumberFromFen(startingFen) - 1) * 2 +
      (isBlackToMoveFromFen(startingFen) ? 1 : 0)
    : 0;

  return {
    url: `https://lichess.org/analysis/pgn/${tokens.join("_")}#${startPly + plies}`,
    includedMoves,
    truncated: includedMoves < moves.length,
  };
}

/**
 * Convert a FEN string to a human-readable piece list.
 *
 * @example
 * fenToPieceList("7R/5k2/5p2/5K2/8/8/8/8 w - - 0 1")
 * // => { white: ["Kf5", "Rh8"], black: ["Kf7", "f6"] }
 *
 * Output format:
 * - King, Queen, Rook, Bishop, Knight use piece letter prefix: "Kf5", "Qd1", "Rh8", "Bc4", "Nf3"
 * - Pawns use only the square: "e4", "d5", "f6"
 * - Pieces are sorted: K, Q, R, B, N, then pawns (each group alphabetically by square)
 */
export function fenToPieceList(fen: string): {
  white: string[];
  black: string[];
} {
  const PIECE_ORDER: Record<PieceType, number> = {
    k: 0,
    q: 1,
    r: 2,
    b: 3,
    n: 4,
    p: 5,
  };

  // Sorted by piece type, then alphabetically by square within a type.
  const sorted = [...fenToPlacements(fen)].sort((a, b) =>
    PIECE_ORDER[a.type] !== PIECE_ORDER[b.type]
      ? PIECE_ORDER[a.type] - PIECE_ORDER[b.type]
      : a.square.localeCompare(b.square),
  );

  const labelsOf = (color: PieceColor): string[] =>
    sorted
      .filter((piece) => piece.color === color)
      .map(({ type, square }) =>
        type === "p" ? square : `${type.toUpperCase()}${square}`,
      );

  return { white: labelsOf("w"), black: labelsOf("b") };
}

/**
 * Lightweight FEN format validation without chess.js.
 * Checks the piece placement (8 ranks, valid characters, one digit per run
 * of empty squares, 8 squares per rank) and the turn, but nothing after the
 * turn field and not position legality. Two fields are enough.
 */
export function validateFenFormat(fen: string): boolean {
  // FEN must have at least 2 parts (board and turn). A FEN with only the
  // board has no `parts[1]`, so the turn check at the end rejects it.
  const parts = splitFenFields(fen);

  // The same board rule validateFenStructure applies, so the two never
  // disagree about a board.
  if (findPiecePlacementError(parts[0]) !== null) return false;

  // Validate turn
  if (parts[1] !== "w" && parts[1] !== "b") return false;

  return true;
}

const FILE_INDEX: Record<string, number> = {
  a: 0,
  b: 1,
  c: 2,
  d: 3,
  e: 4,
  f: 5,
  g: 6,
  h: 7,
};

/**
 * Convert an algebraic square name (e.g. "e4") to a flat board index where
 * 0 = a8 and 63 = h1 — the inverse of {@link boardIndexToSquare}, and the
 * convention {@link fenToBoardFlat} produces. Returns `null` for malformed
 * input, so it can be pointed at a FEN field the user supplied.
 */
export function squareToBoardIndex(square: string): number | null {
  if (square.length !== 2) return null;
  const fileIdx = FILE_INDEX[square[0]];
  const rankNum = parseInt(square[1], 10);
  if (
    fileIdx === undefined ||
    Number.isNaN(rankNum) ||
    rankNum < 1 ||
    rankNum > 8
  ) {
    return null;
  }
  // rank 8 → row 0, rank 1 → row 7
  const rowIdx = 8 - rankNum;
  return rowIdx * 8 + fileIdx;
}

/** A castling right as it appears in a FEN's third field. */
export type CastlingRight = "K" | "Q" | "k" | "q";

/** Every castling right, in the order a FEN spells them. */
export const CASTLING_RIGHTS: readonly CastlingRight[] = ["K", "Q", "k", "q"];

/**
 * One castling right and the king + rook placement it implies. A right only
 * means anything while both pieces still stand on their starting squares.
 *
 * The same four facts answer two different questions, which is why they live
 * here rather than inside either caller: semantic FEN validation asks whether a
 * *declared* right is consistent with the placement, and a position editor asks
 * which rights it may *offer* for the placement in hand. Written once, a
 * mistake in a home square is one mistake rather than two that disagree.
 */
export const CASTLING_REQUIREMENTS: Readonly<
  Record<
    CastlingRight,
    {
      kingSquare: string;
      kingPiece: string;
      rookSquare: string;
      rookPiece: string;
    }
  >
> = {
  K: { kingSquare: "e1", kingPiece: "K", rookSquare: "h1", rookPiece: "R" },
  Q: { kingSquare: "e1", kingPiece: "K", rookSquare: "a1", rookPiece: "R" },
  k: { kingSquare: "e8", kingPiece: "k", rookSquare: "h8", rookPiece: "r" },
  q: { kingSquare: "e8", kingPiece: "k", rookSquare: "a8", rookPiece: "r" },
};

/**
 * Whether `board` (as produced by {@link fenToBoardFlat}) still has the king
 * and rook that `right` requires on their home squares.
 */
export function castlingRightSatisfied(
  board: readonly string[],
  right: CastlingRight,
): boolean {
  const req = CASTLING_REQUIREMENTS[right];
  // Square names are constants → squareToBoardIndex never returns null here.
  return (
    board[squareToBoardIndex(req.kingSquare)!] === req.kingPiece &&
    board[squareToBoardIndex(req.rookSquare)!] === req.rookPiece
  );
}
