'use client';

import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { fenToPieceList, isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';

import { CircleMarker } from '@/app/[locale]/(public)/practice/(free-play)/puzzle/_components/CircleMarker';

type Props = {
  fen: string;
  /**
   * Whether to show the "White/Black to move" line. Meaningful for puzzles
   * (you solve as the side to move) but noise for position-memory, where the
   * task is only to recall the position. Defaults to `true`.
   */
  showSideToMove?: boolean;
  /**
   * Draws the lines alone, without the card, for a caller that lays them on a
   * surface of its own (the frosted mask of a detail page's board).
   */
  frameless?: boolean;
};

/**
 * Character-based piece list display ("White Pieces: Kh4 g2 h3"). The side
 * to move leads with the same disc as a puzzle's move tables
 * (`CircleMarker`: ○ White, ● Black), so the side reads at a glance.
 * Shared between the puzzle and position-memory features so both render
 * identically.
 *
 * Translation keys live under `practice.puzzle.detail` for historical
 * reasons — they are semantically piece-label strings, not puzzle-specific.
 */
export function PiecesInfo({ fen, showSideToMove = true, frameless = false }: Props) {
  const t = useTranslations('practice.puzzle.detail');

  const isBlackToMove = isBlackToMoveFromFen(fen);
  const pieceList = fenToPieceList(fen);

  return (
    <div
      className={frameless ? 'space-y-2' : 'rounded-lg border border-border bg-card p-4 space-y-2'}
    >
      {showSideToMove && (
        <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
          <CircleMarker color={isBlackToMove ? 'b' : 'w'} />
          {isBlackToMove ? t('blackToMove') : t('whiteToMove')}
        </p>
      )}
      <p className="text-sm text-foreground">
        <span className="font-medium">{t('whitePiecesLabel')}:</span>{' '}
        {pieceList.white.length > 0 ? pieceList.white.join(' ') : t('noPieces')}
      </p>
      <p className="text-sm text-foreground">
        <span className="font-medium">{t('blackPiecesLabel')}:</span>{' '}
        {pieceList.black.length > 0 ? pieceList.black.join(' ') : t('noPieces')}
      </p>
    </div>
  );
}
