import { worthConsidering } from '@blindfold-chess/features/puzzle';

import type { Arrow, BoardAnnotations } from '@/lib/board-annotations/types';
import type { PositionAnalysis } from '@/lib/engines/stockfish/create-position-analyzer';

/**
 * The engine's candidates as arrows on the board: the best move green, those
 * close to it blue. A clearly worse candidate gets none (it is still in the
 * list), so a second arrow always says that another move may work too.
 */
export function engineArrows(
  fen: string,
  analysis: PositionAnalysis | null
): BoardAnnotations | null {
  if (analysis === null || typeof analysis === 'string') return null;

  const arrows: Arrow[] = [];
  for (const { from, to } of worthConsidering(fen, analysis)) {
    // Promotions to different pieces are one arrow.
    if (arrows.some((arrow) => arrow.from === from && arrow.to === to)) continue;
    arrows.push({ from, to, color: arrows.length === 0 ? 'green' : 'blue' });
  }
  // The best move is drawn last, on top where arrows cross.
  return { arrows: arrows.reverse(), circles: [] };
}
