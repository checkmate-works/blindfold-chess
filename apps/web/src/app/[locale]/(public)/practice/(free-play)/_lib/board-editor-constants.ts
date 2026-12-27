import type { PieceColor } from '@blindfold-chess/types';

export type EditorTab = 'board' | 'fen';
/** Alias of the canonical {@link PieceColor}, kept for existing importers. */
export type SideToMove = PieceColor;
