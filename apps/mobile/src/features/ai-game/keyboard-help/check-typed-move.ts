/**
 * Checking a practice answer (キーボード入力の練習の判定): whether what a
 * player typed on the keypad plays the move a practice task asks for.
 */
import {
  executeMove,
  findDisambiguations,
} from "@blindfold-chess/features/chess-core";

export type TypedMoveResult =
  | { kind: "matched" }
  | { kind: "otherMove"; san: string }
  | { kind: "ambiguous"; candidates: readonly string[] }
  | { kind: "notAMove" };

/**
 * Plays `input` from `target.fen` through `executeMove`, the same chess.js
 * call the game makes, and compares the move it plays with `target.san`.
 *
 * Judging by the move played, not by the characters typed, makes every way
 * of writing a move that the game accepts right in practice too: × left
 * out (`Nd4` for `Nxd4`), + or # left out or typed (`Re8`, `Re8#`), = left
 * out (`e8Q`), an origin typed where none is needed (`Nb1d2`). A way the
 * game refuses (`nf3`, `e8` without the piece) is refused here as well, so
 * practice never teaches what fails in a game.
 *
 * A miss is one of three, each told differently:
 * - `otherMove`: a legal move, but not the one asked for; `san` is what the
 *   game would have played.
 * - `ambiguous`: two or more pieces of the kind can reach the square and
 *   the input does not say which; `candidates` come from
 *   `findDisambiguations`, the function the game's own hint for this case
 *   uses, so practice names the same moves the game would.
 * - `notAMove`: anything else the game refuses.
 */
export function checkTypedMove(
  target: { fen: string; san: string },
  input: string,
): TypedMoveResult {
  const played = executeMove(target.fen, input);
  if (played) {
    return played.moveResult.san === target.san
      ? { kind: "matched" }
      : { kind: "otherMove", san: played.moveResult.san };
  }
  const candidates = findDisambiguations(target.fen, input);
  return candidates.length > 0
    ? { kind: "ambiguous", candidates }
    : { kind: "notAMove" };
}
