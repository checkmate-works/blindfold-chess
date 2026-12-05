'use client';

import { useState } from 'react';

import { BoardFrame } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';
import { FaEyeSlash } from 'react-icons/fa';

import { InlineBoardView } from '@/app/[locale]/(public)/games/play/_components/InlineBoardView';
import { MOVE_NAV_SIDE_BUTTON_CLASS } from '@/app/[locale]/(public)/games/play/_components/MoveNavigationRow';
import { useGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';

type Props = {
  fen: string;
};

/**
 * The board at the top of a puzzle's or a position-memory problem's detail
 * page, hidden the way an AI game's board is in peek mode: under the frosted
 * mask with "Tap to reveal", which also shows where the board is on a phone,
 * where its card has no border against the panel. The piece list the reader
 * works from blind sits under it (`PiecesInfo`, placed by the page).
 *
 * Revealing is free and the board is not played on: this is a look at the
 * position before starting, not a scored session, so there is no move input
 * and no peek counting. The opened board draws every piece, starts facing
 * the side to move so the position reads the way the solver will face it,
 * and gains a row under it with the flip and the eye that masks it again. A
 * masked board has no side to face, so the row comes only with the opened
 * board.
 *
 * It leads the page, and on a phone it meets the panel's top edge as an AI
 * game's board does (`PlayClient`): the panel's top padding is cancelled
 * below `sm`, where the board card is full-bleed.
 *
 * The exam pages and a custom position keep the "Show board" accordion
 * (`PositionPeekBoard`), where the board sits under the task rather than
 * leading the page.
 */
export function PositionCoverBoard({ fen }: Props) {
  const tPlay = useTranslations('play');
  const { preferences } = useGamePreferences();
  const blackToMove = isBlackToMoveFromFen(fen);
  const [revealed, setRevealed] = useState(false);
  const [flipped, setFlipped] = useState(blackToMove);

  return (
    <BoardFrame className="-mt-4 sm:mt-0">
      <InlineBoardView
        board={{
          fen,
          playerSide: blackToMove ? 'black' : 'white',
          flipped,
          lastMove: null,
          preferences: { ...preferences, showOwnPieces: true, showOpponentPieces: true },
        }}
        moveList={{ movesLength: 0, currentPosition: -1, formattedPgn: [] }}
        navigation={revealed ? { onFlipBoard: () => setFlipped((f) => !f) } : {}}
        visibility={{
          kind: 'always',
          mask: { active: !revealed, dismissable: true, onReveal: () => setRevealed(true) },
        }}
        slots={{
          trailingAction: revealed ? (
            <button
              type="button"
              onClick={() => setRevealed(false)}
              title={tPlay('hideBoard')}
              aria-label={tPlay('hideBoard')}
              className={MOVE_NAV_SIDE_BUTTON_CLASS}
            >
              <FaEyeSlash className="h-4 w-4" aria-hidden />
            </button>
          ) : undefined,
        }}
      />
    </BoardFrame>
  );
}
