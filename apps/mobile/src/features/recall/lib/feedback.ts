import { formatMoveAnchor } from "@blindfold-chess/features/chess-core/move-numbering";
import type { MoveLogEntry } from "@blindfold-chess/features/recall";
import type { Side } from "@blindfold-chess/types";

import type { RecallMoveFeedback } from "@blindfold-chess/features/recall";

type Translate = (key: string, values: Record<string, string>) => string;

/**
 * The snackbar the latest answer raises, from the web's
 * `formatRecallFeedbackMessage`: a wrong move ("12... Nf3 is incorrect")
 * or the answer "I don't know" gave ("The answer was 12... Nxe5"). A right
 * move raises none (`null`): as in a puzzle, the vibration and the game
 * moving on are the answer, and the row over the board shows the move.
 */
export function recallNoticeMessage(
  feedback: RecallMoveFeedback,
  t: Translate,
): string | null {
  const values = {
    movePrefix: formatMoveAnchor(feedback.moveNumber, feedback.isWhiteMove),
    move: feedback.move,
  };
  switch (feedback.type) {
    case "correct":
      return null;
    case "skipped":
      return t("recall.skippedMoveMessage", values);
    case "incorrect":
      return t("recall.incorrectMoveError", values);
  }
}

/** The move the row over the board shows: the latest one on the board. */
export type ShownRecallMove = {
  move: string;
  side: Side;
  /** Played by the auto-filled opponent, rather than entered or revealed. */
  auto: boolean;
  /**
   * The auto-filled moves so far. It rises only with an opponent's reply,
   * the one move the row announces (`OpponentReplyStrip`'s `replyCount`).
   */
  replyCount: number;
};

/**
 * The latest move on the board from the run's log, or `null` before any:
 * wrong tries are skipped, since they did not reach the board.
 */
export function lastRecallMove(
  log: readonly MoveLogEntry[],
): ShownRecallMove | null {
  const replyCount = log.filter((e) => e.status === "auto").length;
  for (let i = log.length - 1; i >= 0; i--) {
    const entry = log[i];
    if (entry.status === "incorrect") continue;
    return {
      move: entry.move,
      side: entry.isWhiteMove ? "white" : "black",
      auto: entry.status === "auto",
      replyCount,
    };
  }
  return null;
}
