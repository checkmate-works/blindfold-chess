'use client';

import { useState } from 'react';

import { BoardFrame, Button } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';
import { FaEye, FaEyeSlash } from 'react-icons/fa';

import { InlineBoardView } from '@/app/[locale]/(public)/games/play/_components/InlineBoardView';
import { MOVE_NAV_SIDE_BUTTON_CLASS } from '@/app/[locale]/(public)/games/play/_components/MoveNavigationRow';
import { PiecesInfo } from '@/app/[locale]/(public)/practice/_components/PiecesInfo';
import { useGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';

type Props = {
  fen: string;
  /** Whether the cover names the side to move (`PiecesInfo`'s). */
  showSideToMove: boolean;
};

/**
 * The board at the top of a puzzle's or a position-memory problem's detail
 * page. The page opens on the position as text, the way a blindfold player
 * takes it in: the board's square is covered by the piece list (and, for a
 * puzzle, the side to move), and only the cover's "Show board" button opens
 * the board. The cover is not itself a button, so a click while reading the
 * list never shows the pieces.
 *
 * Opening it is free and the board is not played on: this is a look at the
 * position before starting, not a scored session, so there is no move
 * input, no peek counting and no blindfold masking. The opened board draws
 * every piece, starts facing the side to move so the position reads the way
 * the solver will face it, and gains a row under it with the flip and the
 * eye that covers it again. A covered board has no side to face, so the row
 * comes only with the opened board.
 *
 * It leads the page, and on a phone it meets the panel's top edge as an AI
 * game's board does (`PlayClient`): the panel's top padding is cancelled
 * below `sm`, where the board card is full-bleed.
 *
 * The exam pages and a custom position keep the "Show board" accordion
 * (`PositionPeekBoard`), where the board sits under the task rather than
 * leading the page.
 */
export function PositionCoverBoard({ fen, showSideToMove }: Props) {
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
          kind: 'cover',
          covered: !revealed,
          face: (
            <div className="flex flex-1 flex-col items-center gap-4 p-4 sm:p-6">
              <div className="flex w-full flex-1 items-center">
                <PiecesInfo fen={fen} showSideToMove={showSideToMove} frameless />
              </div>
              <Button
                variant="outline"
                icon={<FaEye aria-hidden />}
                onClick={() => setRevealed(true)}
              >
                {tPlay('showBoard')}
              </Button>
            </div>
          ),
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
