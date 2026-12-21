'use client';

import type { ReactNode } from 'react';

import { BoardSkeleton } from '@/app/_components';
import { DISPLAY_RANKS, FILES, isLightSquare } from '@blindfold-chess/features/common';
import { STARTING_POSITION_PIECES } from '@blindfold-chess/features/coordinate-quiz';
import { ChessPieceIcon } from '@blindfold-chess/icons';
import type { Side, Square } from '@blindfold-chess/types';

import { getBoardThemeColors } from '@/lib/games/board-themes';

import { useGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';

type Props = {
  orientation: Side;
  onSquareClick: (square: Square) => void;
  highlightedSquares?: Record<string, 'correct' | 'incorrect' | 'target'>;
  /**
   * Draws the starting position's pieces faintly on their squares, as a
   * backdrop that helps a beginner tie coordinates to the pieces they know.
   * Off unless asked for, because the challenge shares this board and must
   * stay empty: with the pieces shown, the 32 squares of ranks 1, 2, 7 and 8
   * can be answered from piece memory, which a ranked run must not allow.
   * The pieces take no clicks (the square under them still does) and stay
   * through the right/wrong highlight.
   */
  showStartingPosition?: boolean;
  children?: ReactNode;
};

export function CoordinateQuizBoard({
  orientation,
  onSquareClick,
  highlightedSquares = {},
  showStartingPosition = false,
  children,
}: Props) {
  const { preferences, isLoaded } = useGamePreferences();
  const themeColors = getBoardThemeColors(preferences.boardTheme);
  const files = orientation === 'white' ? FILES : [...FILES].reverse();

  const ranks = orientation === 'white' ? DISPLAY_RANKS : [...DISPLAY_RANKS].reverse();

  const getHighlightColor = (highlight: 'correct' | 'incorrect' | 'target') => {
    switch (highlight) {
      case 'correct':
        return 'bg-success';
      case 'incorrect':
        return 'bg-destructive';
      case 'target':
        return 'bg-green-500 dark:bg-green-700 ring-2 ring-inset ring-green-600/50 dark:ring-green-800/50';
      default:
        return '';
    }
  };

  if (!isLoaded) {
    return (
      <div className="block w-full max-w-md mx-auto">
        <BoardSkeleton />
      </div>
    );
  }

  return (
    <div className="block w-full max-w-md mx-auto">
      <div className="relative w-full aspect-square overflow-hidden rounded-none sm:rounded-lg">
        {ranks.map((rank, rankIndex) => (
          <div key={rank} className="flex h-[12.5%]">
            {files.map((file, fileIndex) => {
              const square = `${file}${rank}` as Square;
              const isLight = isLightSquare(fileIndex, rankIndex);
              const highlight = highlightedSquares[square];
              const highlightColor = highlight ? getHighlightColor(highlight) : '';
              const piece = showStartingPosition ? STARTING_POSITION_PIECES[square] : undefined;

              return (
                <button
                  key={square}
                  onClick={() => onSquareClick(square)}
                  className={`
                    w-[12.5%] h-full relative touch-manipulation select-none
                    transition-all duration-200
                    hover:brightness-110 active:brightness-90
                    ${highlightColor || (isLight ? themeColors.light : themeColors.dark)}
                  `}
                  aria-label={square}
                >
                  {piece && (
                    <ChessPieceIcon
                      type={piece.type}
                      color={piece.color}
                      aria-hidden="true"
                      data-starting-piece={`${piece.color}${piece.type}`}
                      className="absolute inset-[4%] h-[92%] w-[92%] opacity-40 pointer-events-none"
                    />
                  )}
                </button>
              );
            })}
          </div>
        ))}
        {children}
      </div>
    </div>
  );
}
