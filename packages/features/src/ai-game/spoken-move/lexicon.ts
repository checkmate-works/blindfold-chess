import type { Locale, PieceType } from "@blindfold-chess/types";

/**
 * One thing a spoken move is made of, as the tokenizer reads it out of a
 * transcript.
 *
 * - `piece`: a piece name. Before the destination it is the piece that
 *   moves, after it the piece a pawn promotes to.
 * - `file` / `rank`: half a square. `optional` marks a word that is a
 *   coordinate only sometimes: Spanish "a" is the a-file and also "to"
 *   ("caballo a f3"), Japanese "に" is rank 2 and also the particle after
 *   the destination ("ナイトf3に"). `orBishop` marks a lone "b", which is
 *   the b-file in "b takes c4" and the bishop in a spelled-out "B c4".
 *   The matcher tries each reading and keeps the legal ones.
 * - `castle`: the word for castling, with no side.
 * - `side`: the side of a castling ("short", "queenside").
 * - `unread`: one or more words in a row that the lexicon does not know
 *   and that are no part of a move as far as it can tell ("hello", "無い").
 *   It may be a piece name the recognizer wrote some other way, which is
 *   why the matcher does not trust a pawn move that follows one.
 */
export type SpokenToken =
  | { kind: "piece"; piece: PieceType }
  | { kind: "file"; file: string; optional?: true; orBishop?: true }
  | { kind: "rank"; rank: string; optional?: true }
  | { kind: "castle" }
  | { kind: "side"; side: "k" | "q" }
  | { kind: "unread" };

/**
 * What a recognizer's words stand for, keyed by the word as the tokenizer
 * normalizes it: lower case, Latin diacritics removed, hiragana turned to
 * katakana, hyphens and `=` deleted. A key may be several words. An empty
 * list is a word to step over whole: one that is said around a move and
 * names no part of it ("takes", "check", "を"), which would otherwise
 * count as `unread`, or one a shorter key would match inside
 * ("アンパッサン" holds "サン", rank 3).
 */
export type SpokenLexicon = Readonly<Record<string, readonly SpokenToken[]>>;

const piece = (p: PieceType): SpokenToken[] => [{ kind: "piece", piece: p }];
const file = (f: string): SpokenToken[] => [{ kind: "file", file: f }];
const maybeFile = (f: string): SpokenToken[] => [
  { kind: "file", file: f, optional: true },
];
const rank = (r: string): SpokenToken[] => [{ kind: "rank", rank: r }];
const CASTLE: SpokenToken[] = [{ kind: "castle" }];
const SHORT: SpokenToken[] = [{ kind: "side", side: "k" }];
const LONG: SpokenToken[] = [{ kind: "side", side: "q" }];
const SKIP: SpokenToken[] = [];

/**
 * Read the same in every language: castling as it is written (the hyphens
 * are gone by the time a key is looked up), the radiotelephony alphabet,
 * which players fall back on when a recognizer keeps mishearing a letter
 * name, and the English names of the pieces and of castling.
 *
 * The English names are here because the AI's move is read aloud in English
 * whatever the app's language (`spokenMoveText`), so a player repeats
 * "bishop c4" to a Spanish recognizer, and because Japanese dictation
 * switches scripts mid-move and writes "Nights C3" or "Queen D4". A piece
 * name that is not read is stepped over, and what is left ("c4") is a pawn
 * move. None of these words is one in Spanish or Portuguese.
 */
const COMMON: SpokenLexicon = {
  oo: [...CASTLE, ...SHORT],
  "00": [...CASTLE, ...SHORT],
  ooo: [...CASTLE, ...LONG],
  "000": [...CASTLE, ...LONG],
  alpha: file("a"),
  alfa: file("a"),
  bravo: file("b"),
  charlie: file("c"),
  delta: file("d"),
  echo: file("e"),
  foxtrot: file("f"),
  golf: file("g"),
  hotel: file("h"),
  king: piece("k"),
  queen: piece("q"),
  rook: piece("r"),
  bishop: piece("b"),
  knight: piece("n"),
  night: piece("n"),
  nights: piece("n"),
  pawn: piece("p"),
  castle: CASTLE,
  castles: CASTLE,
  castling: CASTLE,
  kingside: SHORT,
  "king side": SHORT,
  queenside: LONG,
  "queen side": LONG,
  // What the AI's voice says around a move, and "x" as SAN writes a capture.
  x: SKIP,
  takes: SKIP,
  to: SKIP,
  promotes: SKIP,
  check: SKIP,
  checkmate: SKIP,
  mate: SKIP,
};

/**
 * English. Beside the names in `COMMON` it lists what dictation writes
 * when it hears a word rather than a chess term: "rock" for rook, "for"
 * for four, "see" for c. "to" is left out on purpose: in "knight to
 * f3" it is not rank 2, and a rank 2 is nearly always written as a digit.
 */
const EN: SpokenLexicon = {
  rock: piece("r"),
  nite: piece("n"),
  horse: piece("n"),
  pond: piece("p"),
  bee: file("b"),
  be: file("b"),
  see: file("c"),
  sea: file("c"),
  dee: file("d"),
  ef: file("f"),
  eff: file("f"),
  gee: file("g"),
  aitch: file("h"),
  one: rank("1"),
  won: rank("1"),
  two: rank("2"),
  too: rank("2"),
  three: rank("3"),
  four: rank("4"),
  for: rank("4"),
  five: rank("5"),
  six: rank("6"),
  seven: rank("7"),
  eight: rank("8"),
  ate: rank("8"),
  // Android en-US can transcribe "e eight queen" as "Ea Queen".
  // Only the complete promotion phrase supplies the missing rank.
  "ea queen": [...file("e"), ...rank("8"), ...piece("q")],
  short: SHORT,
  long: LONG,
  take: SKIP,
  capture: SKIP,
  captures: SKIP,
  promote: SKIP,
  the: SKIP,
  on: SKIP,
  from: SKIP,
  and: SKIP,
  en: SKIP,
  passant: SKIP,
};

/**
 * Japanese, in katakana (the tokenizer turns hiragana into it). Japanese
 * dictation writes squares as "F3" far more often than "エフさん", but both
 * are read. "ニ" is optional because it is also the particle that follows
 * a destination. "シ" (four) is left out: it would match inside too many
 * other words, and "ヨン" is what players say.
 */
const JA: SpokenLexicon = {
  キング: piece("k"),
  クイーン: piece("q"),
  クィーン: piece("q"),
  クイン: piece("q"),
  ルーク: piece("r"),
  ルック: piece("r"),
  ビショップ: piece("b"),
  ナイト: piece("n"),
  // What dictation writes for "ナイト" when it hears a surname.
  内藤: piece("n"),
  ポーン: piece("p"),
  エー: file("a"),
  エイ: file("a"),
  ビー: file("b"),
  シー: file("c"),
  ディー: file("d"),
  デー: file("d"),
  イー: file("e"),
  イイ: file("e"),
  エフ: file("f"),
  ジー: file("g"),
  エイチ: file("h"),
  エッチ: file("h"),
  アルファ: file("a"),
  ブラボー: file("b"),
  チャーリー: file("c"),
  デルタ: file("d"),
  エコー: file("e"),
  フォックストロット: file("f"),
  ゴルフ: file("g"),
  ホテル: file("h"),
  イチ: rank("1"),
  ニ: [{ kind: "rank", rank: "2", optional: true }],
  サン: rank("3"),
  ヨン: rank("4"),
  ゴ: rank("5"),
  ロク: rank("6"),
  ナナ: rank("7"),
  シチ: rank("7"),
  ハチ: rank("8"),
  ワン: rank("1"),
  ツー: rank("2"),
  スリー: rank("3"),
  フォー: rank("4"),
  ファイブ: rank("5"),
  シックス: rank("6"),
  セブン: rank("7"),
  エイト: rank("8"),
  一: rank("1"),
  二: rank("2"),
  三: rank("3"),
  四: rank("4"),
  五: rank("5"),
  六: rank("6"),
  七: rank("7"),
  八: rank("8"),
  キャスリング: CASTLE,
  ショート: SHORT,
  キングサイド: SHORT,
  ロング: LONG,
  クイーンサイド: LONG,
  クィーンサイド: LONG,
  アンパッサン: SKIP,
  プロモーション: SKIP,
  チェックメイト: SKIP,
  チェック: SKIP,
  テイクス: SKIP,
  テイク: SKIP,
  取ル: SKIP,
  トル: SKIP,
  // Particles, as the tokenizer's katakana writes them.
  ヲ: SKIP,
  ヘ: SKIP,
  デ: SKIP,
  カラ: SKIP,
};

/**
 * Spanish, without accents (the tokenizer removes them). "a" and "de" are
 * the a- and d-files and also the prepositions of "caballo de g1 a f3".
 */
const ES: SpokenLexicon = {
  rey: piece("k"),
  dama: piece("q"),
  reina: piece("q"),
  torre: piece("r"),
  alfil: piece("b"),
  caballo: piece("n"),
  peon: piece("p"),
  a: maybeFile("a"),
  be: file("b"),
  ce: file("c"),
  de: maybeFile("d"),
  efe: file("f"),
  ge: file("g"),
  hache: file("h"),
  uno: rank("1"),
  dos: rank("2"),
  tres: rank("3"),
  cuatro: rank("4"),
  cinco: rank("5"),
  seis: rank("6"),
  siete: rank("7"),
  ocho: rank("8"),
  // "echo" as a Spanish recognizer writes it.
  eco: file("e"),
  enroque: CASTLE,
  corto: SHORT,
  largo: LONG,
  por: SKIP,
  captura: SKIP,
  toma: SKIP,
  come: SKIP,
  corona: SKIP,
  jaque: SKIP,
  el: SKIP,
  la: SKIP,
  al: SKIP,
};

/**
 * Brazilian Portuguese, without accents. "a", "de" and "e" are files and
 * also "to", "from" and "and".
 */
const PT_BR: SpokenLexicon = {
  rei: piece("k"),
  dama: piece("q"),
  rainha: piece("q"),
  torre: piece("r"),
  bispo: piece("b"),
  cavalo: piece("n"),
  peao: piece("p"),
  a: maybeFile("a"),
  be: file("b"),
  ce: file("c"),
  de: maybeFile("d"),
  e: maybeFile("e"),
  efe: file("f"),
  ge: file("g"),
  aga: file("h"),
  um: rank("1"),
  dois: rank("2"),
  tres: rank("3"),
  quatro: rank("4"),
  cinco: rank("5"),
  seis: rank("6"),
  sete: rank("7"),
  oito: rank("8"),
  // "echo" as a Portuguese recognizer writes it.
  eco: file("e"),
  roque: CASTLE,
  pequeno: SHORT,
  curto: SHORT,
  grande: LONG,
  longo: LONG,
  por: SKIP,
  captura: SKIP,
  toma: SKIP,
  come: SKIP,
  promove: SKIP,
  xeque: SKIP,
  para: SKIP,
  o: SKIP,
};

/** The words read in each app language, the common ones included. */
export const SPOKEN_LEXICONS: Readonly<Record<Locale, SpokenLexicon>> = {
  en: { ...COMMON, ...EN },
  ja: { ...COMMON, ...JA },
  es: { ...COMMON, ...ES },
  "pt-BR": { ...COMMON, ...PT_BR },
};

/**
 * The chess words to hand a recognizer as the phrases it should expect
 * (`contextualStrings` on iOS and Android), so that it writes "knight"
 * rather than "night". Only the proper names of each language: the
 * misheard spellings in the lexicons are what this list is there to avoid.
 */
export const SPOKEN_MOVE_VOCABULARY: Readonly<
  Record<Locale, readonly string[]>
> = {
  en: [
    "king",
    "queen",
    "rook",
    "bishop",
    "knight",
    "pawn",
    "takes",
    "castle",
    "kingside",
    "queenside",
  ],
  ja: [
    "キング",
    "クイーン",
    "ルーク",
    "ビショップ",
    "ナイト",
    "ポーン",
    "テイク",
    "キャスリング",
    "キングサイド",
    "クイーンサイド",
  ],
  es: [
    "rey",
    "dama",
    "torre",
    "alfil",
    "caballo",
    "peón",
    "por",
    "enroque corto",
    "enroque largo",
  ],
  "pt-BR": [
    "rei",
    "dama",
    "torre",
    "bispo",
    "cavalo",
    "peão",
    "por",
    "roque pequeno",
    "roque grande",
  ],
};
