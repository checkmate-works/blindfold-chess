import { useCallback, useState } from 'react';

import type { MoveSquares } from '@/lib/board/move-squares';

type Params = {
  /** Half-moves played so far: the position a rejection belongs to. */
  ply: number;
  /** Counts the attempt in the operation log (once per rejection). */
  recordInvalid: (attempt?: string, squares?: MoveSquares) => void;
  /**
   * Clears a typed move's error, so the page names only the latest refusal:
   * the status slot shows a typed error ahead of a board one.
   */
  clearTypedError: () => void;
};

type Result = {
  /**
   * The SAN-shaped label of the move the board refused (`Nf3`, `exd5`) while
   * it still speaks of the position on the board; null otherwise. An empty
   * string means a refusal the board could not name.
   */
  rejectedAttempt: string | null;
  /** The board's `onIllegalMove`: counts the attempt and announces it. */
  rejectBoardMove: (attempt?: string, squares?: MoveSquares) => void;
  /** Takes the announcement away (next input, next submission, undo). */
  clearBoardRejection: () => void;
};

/**
 * A tap or drop the board found no legal move for, kept so the page can say
 * which move was refused. Without it the piece just slides back to its
 * square, which looks exactly like a drag the player cancelled, and the
 * refusal goes unnoticed even though the operation log counts it.
 *
 * Kept apart from the typed move's `error` because nothing was typed: the
 * input's red ring and the legal-moves hint answer typed attempts only. The
 * attempt is counted here and only here — board moves never pass through the
 * typed path's counter. Tied to the ply it was refused at, so once a move is
 * made or taken back it no longer describes the board.
 */
export function useBoardMoveRejection({ ply, recordInvalid, clearTypedError }: Params): Result {
  const [rejection, setRejection] = useState<{ attempt: string; ply: number } | null>(null);

  const rejectBoardMove = useCallback(
    (attempt?: string, squares?: MoveSquares) => {
      recordInvalid(attempt, squares);
      clearTypedError();
      setRejection({ attempt: attempt ?? '', ply });
    },
    [recordInvalid, clearTypedError, ply]
  );

  const clearBoardRejection = useCallback(() => setRejection(null), []);

  return {
    rejectedAttempt: rejection && rejection.ply === ply ? rejection.attempt : null,
    rejectBoardMove,
    clearBoardRejection,
  };
}
