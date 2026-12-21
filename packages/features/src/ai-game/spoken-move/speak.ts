import type { PieceType } from "@blindfold-chess/types";

/**
 * The words a move is read aloud with, in English whatever the app's
 * language. A system voice of another language reads the square in its own
 * numbers: the Japanese voice says c4 as "シーヨン", which no move list or
 * board uses. Players learn notation from English names (SAN's letters are
 * their initials), and the recognizer accepts a move said either way, so
 * repeating what was heard still works. The words are the plainest
 * names, and squares stay as written ("f3"): an English voice reads a
 * letter and a digit correctly, and spelling them out ("eff three") reads
 * worse.
 */
export const ENGLISH_PIECES = {
  p: "pawn",
  k: "king",
  q: "queen",
  r: "rook",
  b: "bishop",
  n: "knight",
} as const;

const WORDS = {
  pieces: ENGLISH_PIECES,
  takes: "takes",
  check: "check",
  checkmate: "checkmate",
  castleShort: "castles kingside",
  castleLong: "castles queenside",
  promotesTo: (piece: string) => `promotes to ${piece}`,
} as const;

const SAN =
  /^(?:(O-O-O|O-O)|([KQRBN])?([a-h]?[1-8]?)(x)?([a-h][1-8])(?:=([QRBN]))?)([+#])?[!?]*$/;

const pieceKey = (letter: string) =>
  letter.toLowerCase() as Exclude<PieceType, "p">;

/**
 * A move in SAN as it is read aloud, in English (`WORDS` says why): `Nf3` is "knight f3",
 * `exd5+` "e takes d5, check", `O-O-O` "castles queenside", `e8=Q#`
 * "e8 promotes to queen, checkmate". A string that is not SAN is returned
 * as it is, so the voice still says something rather than nothing.
 */
export function spokenMoveText(san: string): string {
  const words = WORDS;
  const m = SAN.exec(san.trim());
  if (!m) return san;
  const [, castle, piece, from, takes, to, promotion, suffix] = m;

  const parts: string[] = [];
  if (castle) {
    parts.push(castle === "O-O" ? words.castleShort : words.castleLong);
  } else {
    if (piece) parts.push(words.pieces[pieceKey(piece)]);
    if (from) parts.push(from);
    if (takes) parts.push(words.takes);
    parts.push(to);
    if (promotion) {
      parts.push(words.promotesTo(words.pieces[pieceKey(promotion)]));
    }
  }
  const text = parts.join(" ");
  if (suffix === "#") return `${text}, ${words.checkmate}`;
  if (suffix === "+") return `${text}, ${words.check}`;
  return text;
}
