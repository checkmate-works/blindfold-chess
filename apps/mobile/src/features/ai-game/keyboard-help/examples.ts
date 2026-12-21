/**
 * The typed moves the keyboard help shows (キーボードの使い方の例): each
 * the keys a player presses on the SAN keypad, and the move the game plays
 * for them in a position.
 *
 * @description
 * The description of an example is the `keyboardHelp.examples.<key>`
 * string, in the app's language; the position, the keys and the move are
 * here, where a test plays every example through `executeMove`, the same
 * call the game makes, and checks that its keys are all on the keypad and
 * fit in the field (`MAX_NOTATION_INPUT_LENGTH`). A help that shows a move
 * the game refuses, or keys the keypad does not have, fails the build
 * instead of misleading a player.
 *
 * The positions are the voice help's (`voice-input/help-examples.ts`), so a
 * FEN is written once and both helps teach the same moves; a test holds
 * that every move the voice help teaches is taught here too. The keyboard
 * help adds only what typing allows and speech has no word for: leaving out
 * × (`Nd4` for `Nxd4`) and leaving out # (`Re8` for `Re8#`), the latter in
 * the one position of its own, `BACK_RANK_MATE`.
 *
 * What the game accepts is chess.js 1.4.0's `move()`, measured on
 * 2026-12-19; the help's text and the tests follow it:
 * - × may be left out (`Nd4` plays `Nxd4`). A pawn capture needs the
 *   pawn's file (`exd5` and `ed5` play; `d5` and `xd5` do not).
 * - + and # may be typed or left out (`Re8` plays `Re8#`).
 * - The = of a promotion may be left out (`e8Q`), the piece may not (`e8`
 *   is refused).
 * - Piece letters are capitals only (`nf3` is refused), which matters on
 *   the device keyboard.
 * - An origin typed where none is needed still plays (`Nb1d2`, `Ngf3`); one
 *   left out where two pieces can go is refused (`Nd2`).
 */
import type {
  CastlingToken,
  NotationChar,
} from "@blindfold-chess/features/ai-game/notation-input";

import {
  BOTH_CASTLINGS,
  PAWN_CAPTURE,
  PIECE_CAPTURE,
  PROMOTION,
  START,
  THREE_KNIGHTS,
  TWO_KNIGHTS,
  TWO_ROOKS,
} from "../../voice-input/help-examples";

export type KeyboardHelpPageKey =
  "basics" | "captures" | "special" | "twoPieces" | "editing";

export type KeyboardHelpExampleKey =
  | "piece"
  | "pawn"
  | "pieceTakes"
  | "pieceTakesShort"
  | "pawnTakes"
  | "checkOmitted"
  | "castleShort"
  | "castleLong"
  | "promotion"
  | "byFile"
  | "byRank"
  | "bySquare";

export type KeyboardHelpExample = {
  key: KeyboardHelpExampleKey;
  fen: string;
  /** 押すキーを順に並べた文字列。ヘルプと練習の入力例に出す */
  typed: string;
  /** その入力で対局が指す手（chess.js の SAN） */
  san: string;
};

// The rook on e1 mates on e8 behind the black king's own pawns.
const BACK_RANK_MATE = "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1";

/**
 * The help's pages in order, each with the examples under its text.
 * `editing` (deleting, an invalid move, the device keyboard) has none.
 */
export const KEYBOARD_HELP_PAGES: readonly {
  key: KeyboardHelpPageKey;
  examples: readonly KeyboardHelpExample[];
}[] = [
  {
    key: "basics",
    examples: [
      { key: "piece", fen: START, typed: "Nf3", san: "Nf3" },
      { key: "pawn", fen: START, typed: "e4", san: "e4" },
    ],
  },
  {
    key: "captures",
    examples: [
      { key: "pieceTakes", fen: PIECE_CAPTURE, typed: "Nxd4", san: "Nxd4" },
      {
        key: "pieceTakesShort",
        fen: PIECE_CAPTURE,
        typed: "Nd4",
        san: "Nxd4",
      },
      { key: "pawnTakes", fen: PAWN_CAPTURE, typed: "exd5", san: "exd5" },
      { key: "checkOmitted", fen: BACK_RANK_MATE, typed: "Re8", san: "Re8#" },
    ],
  },
  {
    key: "special",
    examples: [
      { key: "castleShort", fen: BOTH_CASTLINGS, typed: "O-O", san: "O-O" },
      {
        key: "castleLong",
        fen: BOTH_CASTLINGS,
        typed: "O-O-O",
        san: "O-O-O",
      },
      { key: "promotion", fen: PROMOTION, typed: "e8=Q", san: "e8=Q+" },
    ],
  },
  {
    key: "twoPieces",
    examples: [
      { key: "byFile", fen: TWO_KNIGHTS, typed: "Nbd2", san: "Nbd2" },
      { key: "byRank", fen: TWO_ROOKS, typed: "R1a3", san: "R1a3" },
      { key: "bySquare", fen: THREE_KNIGHTS, typed: "Nd2e4", san: "Nd2e4" },
    ],
  },
  { key: "editing", examples: [] },
];

/**
 * The practice's tasks: the help's examples in page order, keeping the
 * first of each (position, move) pair, so a second way to type a move the
 * help already showed (`Nd4` beside `Nxd4`) is not asked again. Derived
 * from the pages rather than listed apart, so the practice always asks
 * what the help teaches. Eleven tasks.
 */
export const KEYBOARD_PRACTICE_TARGETS: readonly KeyboardHelpExample[] =
  KEYBOARD_HELP_PAGES.flatMap((page) => page.examples).filter(
    (example, index, all) =>
      all.findIndex((e) => e.fen === example.fen && e.san === example.san) ===
      index,
  );

/**
 * Where the practice starts when it is opened from a page of the keyboard
 * help: the task of the page's first example (the same position and move),
 * and the first task for `editing`, which has no example.
 *
 * @description
 * Each page of the help carries the way into the practice, and it is the
 * only way in, so it starts on the move the player has just read about:
 * reaching the castling task would otherwise take swiping past the four
 * before it, of eleven. Apple's HIG suggests a way to go straight to any
 * item once a row runs past about ten; a help page per chapter is that way
 * here. A screen listing the tasks to choose from was not added: it would
 * be one more screen between the help and the practice.
 */
export const KEYBOARD_PRACTICE_START: Readonly<
  Record<KeyboardHelpPageKey, number>
> = Object.fromEntries(
  KEYBOARD_HELP_PAGES.map(({ key, examples }) => [
    key,
    practiceIndexOf(examples[0]),
  ]),
) as Record<KeyboardHelpPageKey, number>;

function practiceIndexOf(example: KeyboardHelpExample | undefined): number {
  if (!example) return 0;
  return KEYBOARD_PRACTICE_TARGETS.findIndex(
    (target) => target.fen === example.fen && target.san === example.san,
  );
}

/** One key of the SAN keypad: a character, or a castling key. */
export type KeyToken = NotationChar | CastlingToken;

/**
 * Splits `typed` into the keys pressed for it, one per character, except
 * that castling (`O-O`, `O-O-O`) is a single key on the keypad.
 */
export function typedKeys(typed: string): KeyToken[] {
  if (typed === "O-O" || typed === "O-O-O") return [typed];
  return [...typed] as NotationChar[];
}
