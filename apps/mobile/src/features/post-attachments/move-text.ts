import {
  computeMoveNumber,
  formatMoveAnchor,
} from "@blindfold-chess/features/chess-core/move-numbering";

/**
 * An attached game's main line as one line of text, numbered as a score
 * sheet is: `1. e4 e5 2. Nf3`. A game that starts from a position with
 * Black to move opens with the three-dot form (`12... Kg7 13. Qh5`), and the
 * numbers go on from that position's move counter.
 *
 * @param startingFen - The position the game starts from; `null` for the
 *   standard one. A FEN without its side or counter reads as White to move
 *   at move 1.
 */
export function gameMoveText(
  startingFen: string | null,
  moves: readonly string[],
): string {
  const fields = startingFen?.trim().split(/\s+/) ?? [];
  const startsAsBlack = fields[1] === "b";
  const counter = Number.parseInt(fields[5] ?? "", 10);
  const startMoveNumber =
    Number.isInteger(counter) && counter > 0 ? counter : 1;
  return moves
    .map((san, index) => {
      const { moveNumber, isWhiteMove } = computeMoveNumber(
        index,
        startsAsBlack,
        startMoveNumber,
      );
      return isWhiteMove || index === 0
        ? `${formatMoveAnchor(moveNumber, isWhiteMove)} ${san}`
        : san;
    })
    .join(" ");
}
