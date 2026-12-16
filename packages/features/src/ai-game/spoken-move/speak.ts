import type { Locale, PieceType } from "@blindfold-chess/types";

type Words = {
  pieces: Record<Exclude<PieceType, "p">, string>;
  takes: string;
  check: string;
  checkmate: string;
  castleShort: string;
  castleLong: string;
  /** The promotion, after the square: `e8` + "promotes to queen". */
  promotesTo: (piece: string) => string;
};

/**
 * The words a move is read aloud with. They are the plainest names in each
 * language, the ones the recognizer's lexicon (`lexicon.ts`) is built
 * around, so a player who repeats what they heard is understood. Squares
 * stay as written ("f3"): every system voice reads a letter and a digit
 * correctly, and spelling them out ("eff three") reads worse.
 */
const WORDS: Record<Locale, Words> = {
  en: {
    pieces: { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight" },
    takes: "takes",
    check: "check",
    checkmate: "checkmate",
    castleShort: "castles kingside",
    castleLong: "castles queenside",
    promotesTo: (piece) => `promotes to ${piece}`,
  },
  ja: {
    pieces: {
      k: "キング",
      q: "クイーン",
      r: "ルーク",
      b: "ビショップ",
      n: "ナイト",
    },
    takes: "テイク",
    check: "チェック",
    checkmate: "チェックメイト",
    castleShort: "ショートキャスリング",
    castleLong: "ロングキャスリング",
    promotesTo: (piece) => `${piece}に昇格`,
  },
  es: {
    pieces: { k: "rey", q: "dama", r: "torre", b: "alfil", n: "caballo" },
    takes: "captura",
    check: "jaque",
    checkmate: "jaque mate",
    castleShort: "enroque corto",
    castleLong: "enroque largo",
    promotesTo: (piece) => `promociona a ${piece}`,
  },
  "pt-BR": {
    pieces: { k: "rei", q: "dama", r: "torre", b: "bispo", n: "cavalo" },
    takes: "captura",
    check: "xeque",
    checkmate: "xeque-mate",
    castleShort: "roque pequeno",
    castleLong: "roque grande",
    promotesTo: (piece) => `promove a ${piece}`,
  },
};

const SAN =
  /^(?:(O-O-O|O-O)|([KQRBN])?([a-h]?[1-8]?)(x)?([a-h][1-8])(?:=([QRBN]))?)([+#])?[!?]*$/;

const pieceKey = (letter: string) =>
  letter.toLowerCase() as Exclude<PieceType, "p">;

/**
 * A move in SAN as it is read aloud in `locale`: `Nf3` is "knight f3",
 * `exd5+` "e takes d5, check", `O-O-O` "castles queenside", `e8=Q#`
 * "e8 promotes to queen, checkmate". A string that is not SAN is returned
 * as it is, so the voice still says something rather than nothing.
 */
export function spokenMoveText(san: string, locale: Locale): string {
  const words = WORDS[locale];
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
