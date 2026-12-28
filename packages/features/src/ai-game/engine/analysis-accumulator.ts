import type { UciMove } from "@blindfold-chess/types";

import { parseUciInfo } from "../uci-protocol";

/** One of the engine's candidate moves, scored from the side to move's view. */
export type RawAnalysisLine = {
  depth: number;
  /** Centipawns, or ±10000 for a mate. */
  score: number;
  mate?: number;
  /** The candidate itself first, then the play the engine expects. */
  pv: UciMove[];
};

/** The stand-in for a mate's centipawns, above any evaluation. */
const MATE_SCORE = 10000;

/**
 * Collects a MultiPV search's `info` lines into sets of candidates.
 *
 * Stockfish prints the candidates as a block, `multipv 1` first. A block is
 * the only consistent set: taking the latest line per rank instead would show
 * a move twice whenever it changed rank between two blocks. So `onInfo` gives
 * a set back only when its last rank has arrived. A position with fewer legal
 * moves than `multiPv` never has that rank; its block is complete when the
 * next one starts, or when the search ends (`finish`).
 */
export function createAnalysisAccumulator(multiPv: number) {
  let latest: RawAnalysisLine[] = [];
  let block: RawAnalysisLine[] = [];

  function complete(): RawAnalysisLine[] {
    latest = block;
    block = [];
    return latest;
  }

  return {
    /** Feed one raw line. Returns a set of candidates when it completes one. */
    onInfo(message: string): RawAnalysisLine[] | null {
      const info = parseUciInfo(message);
      if (!info || info.bound || info.pv.length === 0) return null;

      const shorter =
        info.multiPv === 1 && block.length > 0 ? complete() : null;
      // A rank that does not continue the block belongs to one whose start
      // was not seen.
      if (info.multiPv !== block.length + 1) return shorter;

      const { score, depth, pv } = info;
      block.push(
        score.kind === "cp"
          ? { depth, score: score.value, pv }
          : {
              depth,
              score: score.value > 0 ? MATE_SCORE : -MATE_SCORE,
              mate: score.value,
              pv,
            },
      );
      return block.length === multiPv ? complete() : shorter;
    },
    /** The candidates the search ended with; empty when it printed none. */
    finish(): RawAnalysisLine[] {
      return block.length >= latest.length && block.length > 0
        ? complete()
        : latest;
    },
  };
}
