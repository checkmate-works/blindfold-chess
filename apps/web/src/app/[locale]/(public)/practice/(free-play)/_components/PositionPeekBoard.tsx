'use client';

import { useState } from 'react';

import { BoardFrame } from '@/app/_components';
import { isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';

import { InlineBoardView } from '@/app/[locale]/(public)/games/play/_components/InlineBoardView';
import { useGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';

type Props = {
  fen: string;
};

/**
 * Collapsible "show board" peek for the blindfold position-detail pages
 * (puzzle / position-memory). Closed by default: those pages are otherwise a
 * text-only piece list (`PiecesInfo`), and expanding this reveals the full
 * visual board on demand.
 *
 * Deliberately non-interactive and always reveals every piece: this is a
 * look-at-the-position aid, not a scored session, so there is no move input,
 * no peek counting, and no blindfold masking. That is also why it stays an
 * accordion while the solving session keeps its board in place under a cover
 * (`PuzzleSessionClient`): there the cover keeps the move input from moving
 * as the board opens, and here there is no input to keep still. The board
 * starts oriented toward the side to move, so the position reads the way the
 * solver will face it, and can be flipped to read it from the other side.
 */
export function PositionPeekBoard({ fen }: Props) {
  const { preferences } = useGamePreferences();
  const blackToMove = isBlackToMoveFromFen(fen);
  const [flipped, setFlipped] = useState(blackToMove);

  return (
    <BoardFrame>
      <InlineBoardView
        board={{
          fen,
          playerSide: blackToMove ? 'black' : 'white',
          flipped,
          lastMove: null,
          preferences: { ...preferences, showOwnPieces: true, showOpponentPieces: true },
        }}
        moveList={{ movesLength: 0, currentPosition: -1, formattedPgn: [] }}
        navigation={{ onFlipBoard: () => setFlipped((f) => !f) }}
        visibility={{ kind: 'accordion' }}
      />
    </BoardFrame>
  );
}
