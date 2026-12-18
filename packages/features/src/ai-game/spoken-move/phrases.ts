import type { Locale, PieceType } from "@blindfold-chess/types";

import { getLegalMoves } from "../../chess-core/moves";
import type { MoveResult } from "../../chess-core/types";
import { SPOKEN_MOVE_VOCABULARY } from "./lexicon";

/** Each piece as a player of the language names it before a square. */
const PIECE_NAMES: Readonly<
  Record<Locale, Readonly<Record<Exclude<PieceType, "p">, string>>>
> = {
  en: { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight" },
  ja: {
    k: "キング",
    q: "クイーン",
    r: "ルーク",
    b: "ビショップ",
    n: "ナイト",
  },
  es: { k: "rey", q: "dama", r: "torre", b: "alfil", n: "caballo" },
  "pt-BR": { k: "rei", q: "dama", r: "torre", b: "bispo", n: "cavalo" },
};

const TAKES = { en: "takes", ja: "テイク", es: "por", "pt-BR": "por" };
const FILES_JA = "エー ビー シー ディー イー エフ ジー エイチ".split(" ");
const RANKS_JA = "イチ ニ サン ヨン ゴ ロク ナナ ハチ".split(" ");
const RANKS_KANA =
  "ワン ツー スリー フォー ファイブ シックス セブン エイト".split(" ");
const RANKS_EN = "one two three four five six seven eight".split(" ");

// Preserve every existing hint. Limit only the optional variants so a
// crowded position doesn't multiply the size of the recognizer request.
const HINT_BUDGET = 100;

/** Send the vocabulary and plain legal moves first, then disambiguation,
 * capture, English playback and pronunciation variants in that order. */
export function spokenMovePhrases(fen: string, locale: Locale): string[] {
  const phrases = new Set<string>(SPOKEN_MOVE_VOCABULARY[locale]);
  let moves: MoveResult[];
  try {
    moves = getLegalMoves(fen, { verbose: true });
  } catch {
    return [...phrases];
  }
  const names = PIECE_NAMES[locale];
  const groups = new Map<string, MoveResult[]>();
  for (const move of moves) {
    // Castling is in the vocabulary, under the name each language gives it.
    if (move.flags.includes("k") || move.flags.includes("q")) continue;
    const plain =
      move.piece === "p" ? move.to : `${names[move.piece]} ${move.to}`;
    phrases.add(plain);
    const group = groups.get(plain) ?? [];
    group.push(move);
    groups.set(plain, group);
  }
  const origins = new Set<string>();
  const specific = new Set<string>();
  const english = new Set<string>();
  const pronunciations = new Set<string>();
  for (const group of groups.values()) {
    const multipleOrigins = new Set(group.map((move) => move.from)).size > 1;
    for (const { piece, from, to, captured, promotion, san } of group) {
      const suffix =
        promotion && promotion !== "p" ? ` ${names[promotion]}` : "";
      if (suffix) specific.add(`${to}${suffix}`);
      const name = piece === "p" ? "" : names[piece] + " ";
      if (multipleOrigins) {
        specific.add(`${name}${from} ${to}${suffix}`);
        if (piece !== "p") {
          // SAN already accounts for pinned pieces and chooses file, rank or both.
          const origin = san.slice(1, san.indexOf(to)).replace("x", "");
          origins.add(`${name}${origin} ${to}`);
          specific.add(`${from} ${to}`);
          if (locale === "ja") {
            const kana = (square: string) =>
              [...square]
                .map(
                  (c) =>
                    FILES_JA["abcdefgh".indexOf(c)] ??
                    RANKS_KANA[Number(c) - 1],
                )
                .join(" ");
            origins.add(`${name}${kana(origin)} ${kana(to)}`);
            specific.add(`${kana(from)} ${kana(to)}`);
          }
        }
      }
      if (captured) {
        // A lone "b" can also name a bishop.
        const origin = from[0] === "b" ? from : from[0];
        const attacker = piece === "p" ? origin : names[piece];
        specific.add(`${attacker} ${TAKES[locale]} ${to}${suffix}`);
      }
      if (locale !== "en" && piece !== "p")
        english.add(`${PIECE_NAMES.en[piece]} ${to}`);
      const rank = Number(to[1]) - 1;
      if (locale === "ja") {
        const file = FILES_JA["abcdefgh".indexOf(to[0])];
        pronunciations.add(`${name}${file} ${RANKS_KANA[rank]}${suffix}`);
        pronunciations.add(`${name}${file} ${RANKS_JA[rank]}${suffix}`);
      } else if (locale === "en") {
        pronunciations.add(`${name}${to[0]} ${RANKS_EN[rank]}${suffix}`);
      }
    }
  }
  for (const phrase of [
    ...origins,
    ...specific,
    ...english,
    ...pronunciations,
  ]) {
    if (phrases.size >= HINT_BUDGET) break;
    phrases.add(phrase);
  }
  return [...phrases];
}
