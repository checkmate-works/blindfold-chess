import { useCallback, useRef, useState } from 'react';

import { findDisambiguations } from '@blindfold-chess/features/chess-core';

/**
 * How many moves refused for an unnamed origin (`Nd2` that two knights
 * reach) bring the explanation. The first is left to the plain "Invalid
 * move": one is as likely a slip as not knowing the rule.
 */
export const AMBIGUOUS_HINT_AFTER = 2;

export type AmbiguousMoveHintState = {
  /** The move as typed, e.g. `Nd2`. */
  move: string;
  /** The legal moves it could have meant (`Nbd2`, `Nfd2`). */
  candidates: string[];
};

type Params = {
  /** The position the player is typing a move for. */
  currentFen: string;
  /** Half-moves played so far: the position a hint belongs to. */
  ply: number;
};

type Result = {
  /** The hint to show under the input, or null. */
  hint: AmbiguousMoveHintState | null;
  /** Call with a typed move the game just refused. */
  noteRefusedMove: (move: string) => void;
  /** The player read the hint, or a move went through. */
  dismiss: () => void;
};

/**
 * Explains a typed move refused because two pieces of its kind can reach the
 * square it names: chess.js does not guess which knight `Nd2` means, so the
 * player is only told the move is invalid although a knight can go there.
 *
 * Such refusals are counted over the game (`findDisambiguations` decides
 * which refusals they are). From the {@link AMBIGUOUS_HINT_AFTER}th, the
 * latest one is offered under the input until it is read or a move goes
 * through, and only in the position it names; a later one brings it back,
 * since the player is evidently still caught by it. Purely an explanation of
 * the notation — it gives away nothing about the position the player does
 * not already know, so it is not counted as an aid.
 */
export function useAmbiguousMoveHint({ currentFen, ply }: Params): Result {
  const refusals = useRef(0);
  const [hint, setHint] = useState<(AmbiguousMoveHintState & { ply: number }) | null>(null);

  const noteRefusedMove = useCallback(
    (move: string) => {
      const candidates = findDisambiguations(currentFen, move);
      if (candidates.length === 0) return;
      refusals.current += 1;
      if (refusals.current >= AMBIGUOUS_HINT_AFTER) {
        setHint({ move, candidates, ply });
      }
    },
    [currentFen, ply]
  );

  const dismiss = useCallback(() => setHint(null), []);

  return {
    hint: hint && hint.ply === ply ? hint : null,
    noteRefusedMove,
    dismiss,
  };
}
