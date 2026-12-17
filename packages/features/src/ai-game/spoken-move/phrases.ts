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

/**
 * The phrases to hand a recognizer for one position (`contextualStrings`
 * on iOS, `EXTRA_BIASING_STRINGS` on Android): the chess words of the
 * language (`SPOKEN_MOVE_VOCABULARY`) and then every legal move the way it
 * is most plainly said, "knight f3" for a piece and "e4" for a pawn.
 *
 * @description
 * The words alone tell a recognizer that "knight" is likelier than
 * "night". The moves add which squares can follow which piece here, which
 * is what separates "knight c3" from "knight d3" or "c3" from "see three"
 * when the audio fits both. Captures, checks and the square a piece leaves
 * are left out: the matcher needs none of them said, and a hint only helps
 * for words a player does say.
 *
 * A move several pieces can make is listed once, so the list stays a few
 * dozen phrases in any position a game reaches.
 *
 * How much a recognizer makes of the list is its own business; both
 * platforms document it as a hint. Never throws: an unparseable `fen`
 * gives the vocabulary alone.
 */
export function spokenMovePhrases(fen: string, locale: Locale): string[] {
  const phrases = new Set<string>(SPOKEN_MOVE_VOCABULARY[locale]);
  let moves: MoveResult[];
  try {
    moves = getLegalMoves(fen, { verbose: true });
  } catch {
    return [...phrases];
  }
  const names = PIECE_NAMES[locale];
  for (const move of moves) {
    // Castling is in the vocabulary, under the name each language gives it.
    if (move.flags.includes("k") || move.flags.includes("q")) continue;
    phrases.add(
      move.piece === "p" ? move.to : `${names[move.piece]} ${move.to}`,
    );
  }
  return [...phrases];
}
