import type { ReactNode } from 'react';

import { LEGAL_MOVES_PIECE_OF } from '@blindfold-chess/features/legal-moves';
import { ChessPieceIcon, PracticeIcon } from '@blindfold-chess/icons';
import type { PieceType } from '@blindfold-chess/types';
import { FaQuestion } from 'react-icons/fa';

import type { LeaderboardModule } from './types';

export type IconSize = 'sm' | 'lg';

const PIECE_ICON_SIZES: Record<IconSize, number> = {
  sm: 24,
  lg: 48,
};

const QUESTION_CLASSES: Record<IconSize, string> = {
  sm: 'w-5 h-5',
  lg: 'w-10 h-10',
};

/**
 * A board without a piece or a random setting shows the module's line icon.
 * It is drawn in the text colour, like the question mark, so the tile follows
 * the theme; the piece artwork is the one exception, being a piece's picture.
 */
const PRACTICE_ICON_SIZES: Record<IconSize, number> = {
  sm: 24,
  lg: 40,
};

/**
 * The shared selection-to-piece table, looked up by an arbitrary leaderboard
 * key: a key of another module is not a selection and yields `undefined`.
 */
const PIECE_KEYS: Readonly<Record<string, PieceType | null>> = LEGAL_MOVES_PIECE_OF;

export function getLeaderboardIcon(
  module: LeaderboardModule,
  settingKey: string,
  size: IconSize = 'sm'
): ReactNode {
  if (settingKey === 'random') {
    return <FaQuestion className={QUESTION_CLASSES[size]} />;
  }

  const pieceType = PIECE_KEYS[settingKey];
  if (pieceType) {
    return <ChessPieceIcon type={pieceType} color="w" size={PIECE_ICON_SIZES[size]} />;
  }

  return <PracticeIcon name={module} size={PRACTICE_ICON_SIZES[size]} aria-hidden="true" />;
}
