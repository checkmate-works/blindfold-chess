/**
 * An evaluation as chess players write it, from white's perspective: `+1.3`
 * in pawns, `#3` for white mating in three, `#-3` for black.
 */
export function formatEvaluation({ score, mate }: { score: number; mate?: number }): string {
  if (mate !== undefined) return `#${mate}`;
  const pawns = (score / 100).toFixed(1);
  if (Number(pawns) === 0) return '0.0';
  return score > 0 ? `+${pawns}` : pawns;
}
