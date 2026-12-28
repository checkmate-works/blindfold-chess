import type { SkillLevel } from '@blindfold-chess/features/ai-game';
import {
  type AnalysisLine,
  ChessEngine,
  type UciMessageChannel,
} from '@blindfold-chess/features/ai-game/engine';
import {
  type MoveResult,
  analyzablePosition,
  executeMove,
  getLegalMoves,
  isCheckmateFen,
  uciToAlgebraic,
} from '@blindfold-chess/features/chess-core';
import { type Result, err, ok } from '@blindfold-chess/features/utils';
import type { AlgebraicNotation, Fen, Square } from '@blindfold-chess/types';

import { createWorkerMessageChannel } from './worker-message-channel';

const STOCKFISH_WORKER_PATH = '/stockfish.js';

/** Below the top level Stockfish plays weaker on purpose, analysis included. */
const FULL_STRENGTH: SkillLevel = 20;

/**
 * Three candidates to depth 18 take about a second on a laptop. The time
 * limit is for slower devices, which then stop at a lower depth.
 */
const SEARCH = { multiPv: 3, depth: 18, movetimeMs: 2000 };

/** Moves shown after a candidate: enough to see the idea on one line. */
const CONTINUATION_PLIES = 5;

export type AnalyzedMove = {
  san: AlgebraicNotation;
  from: Square;
  to: Square;
  /** The play the engine expects after it. */
  continuation: AlgebraicNotation[];
  depth: number;
  /** Centipawns from white's perspective; ±10000 for a mate. */
  score: number;
  /** Mate in N moves (positive = white wins). */
  mate?: number;
};

/** The best moves, or how the game ended where no move is left. */
export type PositionAnalysis = AnalyzedMove[] | 'checkmate' | 'draw';

export type PositionAnalysisError =
  | { kind: 'aborted' }
  /** No game reaches this position, and the engine may crash on it. */
  | { kind: 'unanalyzable' }
  | { kind: 'failed'; cause: unknown };

export type PositionAnalyzer = {
  analyze(
    fen: string,
    options: { signal: AbortSignal; onUpdate?: (moves: AnalyzedMove[]) => void }
  ): Promise<Result<PositionAnalysis, PositionAnalysisError>>;
  /** Ends the worker. An analysis still running never settles. */
  destroy(): void;
};

function toAnalyzedMove(fen: string, line: AnalysisLine): AnalyzedMove | null {
  const moves: MoveResult[] = [];
  let current = fen;
  for (const uci of line.pv.slice(0, CONTINUATION_PLIES + 1)) {
    const san = uciToAlgebraic(uci, current);
    if (!san.ok) break;
    const played = executeMove(current, san.value);
    if (!played) break;
    moves.push(played.moveResult);
    current = played.fen;
  }
  const [first, ...rest] = moves;
  if (!first) return null;
  const { san, from, to } = first;
  const continuation = rest.map((move) => move.san);
  const { depth, score, mate } = line;
  return { san, from, to, continuation, depth, score, ...(mate === undefined ? {} : { mate }) };
}

function toAnalyzedMoves(fen: string, lines: AnalysisLine[]): AnalyzedMove[] {
  return lines.flatMap((line) => toAnalyzedMove(fen, line) ?? []);
}

/**
 * Full-strength Stockfish for studying single positions, in the browser.
 *
 * The engine takes one search at a time, so requests queue; one that is
 * aborted gives its place up at once. Finished analyses are kept, as an
 * author steps back and forth over the same few positions. The worker (and
 * its 7 MB download) starts with the first request, and is replaced after a
 * failure, so asking again is the way to retry.
 */
export function createPositionAnalyzer(
  createChannel: () => UciMessageChannel = () => createWorkerMessageChannel(STOCKFISH_WORKER_PATH)
): PositionAnalyzer {
  let engine: ChessEngine | null = null;
  let destroyed = false;
  let queue: Promise<unknown> = Promise.resolve();
  const finished = new Map<string, AnalyzedMove[]>();

  function currentEngine(): ChessEngine {
    if (!engine) {
      engine = new ChessEngine(createChannel);
      // Before the worker is up this only records the level.
      void engine.setSkillLevel(FULL_STRENGTH);
    }
    return engine;
  }

  async function search(
    fen: Fen,
    signal: AbortSignal,
    onUpdate?: (moves: AnalyzedMove[]) => void
  ): Promise<Result<PositionAnalysis, PositionAnalysisError>> {
    // A request that was still queued must not start a new worker.
    if (signal.aborted || destroyed) return err({ kind: 'aborted' });
    const cached = finished.get(fen);
    if (cached) return ok(cached);

    try {
      const lines = await currentEngine().analyze(fen, {
        ...SEARCH,
        signal,
        onUpdate: onUpdate && ((partial) => onUpdate(toAnalyzedMoves(fen, partial))),
      });
      if (signal.aborted) return err({ kind: 'aborted' });
      const moves = toAnalyzedMoves(fen, lines);
      if (moves.length === 0) return err({ kind: 'failed', cause: new Error('No candidates') });
      finished.set(fen, moves);
      return ok(moves);
    } catch (cause) {
      void engine?.destroy();
      engine = null;
      return err({ kind: 'failed', cause });
    }
  }

  return {
    async analyze(fen, { signal, onUpdate }) {
      const position = analyzablePosition(fen);
      if (!position.ok) return err({ kind: 'unanalyzable' });
      if (isCheckmateFen(position.fen)) return ok('checkmate');
      if (getLegalMoves(position.fen).length === 0) return ok('draw');

      const result = queue.then(() => search(position.fen as Fen, signal, onUpdate));
      queue = result;
      return result;
    },
    destroy() {
      destroyed = true;
      void engine?.destroy();
      engine = null;
    },
  };
}
