'use client';

import { useLayoutEffect, useRef, useState } from 'react';

import { InfoModal } from '@/app/_components/InfoModal';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';

import { InlineBoardView } from '@/app/[locale]/(public)/games/play/_components/InlineBoardView';
import { PiecesInfo } from '@/app/[locale]/(public)/practice/_components/PiecesInfo';
import { useGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';

type Props = {
  fen: string;
  /** Whether the piece list names the side to move (`PiecesInfo`'s). */
  showSideToMove: boolean;
};

/**
 * The board at the top of a puzzle's or a position-memory problem's detail
 * page, hidden the way an AI game's board is in peek mode: under the frosted
 * mask with "Tap to reveal", which also shows where the board is on a phone,
 * where its card has no border against the panel. The piece list the reader
 * works from blind is written on the glass (`mask.content`), with the pill at
 * the mask's foot, as the mobile app's detail page lays it out.
 *
 * Revealing is free and the board is not played on: this is a look at the
 * position before starting, not a scored session, so there is no move input
 * and no peek counting. The opened board draws every piece, starts facing
 * the side to move so the position reads the way the solver will face it,
 * and gains a row under it with the flip and the eye that masks it again (the
 * mask's own `onHide`, as in an AI game). A masked board has no side to face,
 * so the row comes only with the opened board.
 *
 * It leads the page and is sized as an AI game's board is (`PlayClient`):
 * no `BoardFrame`, whose `max-w-md` would hold it at 448px, so it fills its
 * column (the wide one of `PositionDetailLayout` on a desktop, the panel on
 * a phone), and on a phone it meets the panel's top edge, the panel's top
 * padding cancelled below `sm`, where the board card is full-bleed.
 *
 * The exam pages and a custom position keep the "Show board" accordion
 * (`PositionPeekBoard`), where the board sits under the task rather than
 * leading the page.
 */
export function PositionCoverBoard({ fen, showSideToMove }: Props) {
  const { preferences } = useGamePreferences();
  const blackToMove = isBlackToMoveFromFen(fen);
  const [revealed, setRevealed] = useState(false);
  const [flipped, setFlipped] = useState(blackToMove);

  return (
    <div className="-mt-4 sm:mt-0">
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
          mask: {
            active: !revealed,
            dismissable: true,
            onReveal: () => setRevealed(true),
            onHide: () => setRevealed(false),
            content: <MaskPieceList fen={fen} showSideToMove={showSideToMove} />,
          },
        }}
      />
    </div>
  );
}

/**
 * The piece list on the glass. The glass is the board's size and never grows,
 * so the board keeps its square: a list that fits sits centred and lets clicks
 * through to the mask, which reveals; one too long for its room (many pieces,
 * a large text size) is cut off, with "Show all" under it, and the whole list
 * becomes a button that opens it in full in a dialog.
 *
 * The list stays mounted whether or not it is cut, so the observer measuring
 * it keeps its element; being cut is stable, since "Show all" only takes room
 * from a list that was already too long.
 */
function MaskPieceList({ fen, showSideToMove }: Props) {
  const t = useTranslations('practice.puzzle.detail');
  const roomRef = useRef<HTMLDivElement>(null);
  const [cut, setCut] = useState(false);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const room = roomRef.current;
    if (!room) return;
    const measure = () => setCut(room.scrollHeight > room.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(room);
    if (room.firstElementChild) observer.observe(room.firstElementChild);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div className="relative flex h-full flex-col gap-1">
        <div ref={roomRef} className="flex min-h-0 flex-1 flex-col overflow-hidden px-2">
          <div className="my-auto">
            <PiecesInfo fen={fen} showSideToMove={showSideToMove} frameless />
          </div>
        </div>
        {cut && (
          <>
            <span aria-hidden className="self-center text-sm font-medium text-link-primary">
              {t('showAllPieces')}
            </span>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label={t('showAllPieces')}
              className="pointer-events-auto absolute inset-0 rounded-md transition-colors hover:bg-foreground/5"
            />
          </>
        )}
      </div>
      <InfoModal isOpen={open} onClose={() => setOpen(false)} title={t('piecesTitle')}>
        <PiecesInfo fen={fen} showSideToMove={showSideToMove} frameless />
      </InfoModal>
    </>
  );
}
