'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { replayMoves, validateFen } from '@blindfold-chess/features/chess-core';
import {
  type ReviewPosition,
  type SolutionFinding,
  reviewSolution,
} from '@blindfold-chess/features/puzzle';

import {
  type PositionAnalysis,
  type PositionAnalyzer,
  createPositionAnalyzer,
} from '@/lib/engines/stockfish/create-position-analyzer';

export type LiveAnalysis =
  | { status: 'searching'; analysis: PositionAnalysis | null }
  | { status: 'done'; analysis: PositionAnalysis }
  | { status: 'unanalyzable' }
  | { status: 'failed' };

export type SolutionReview =
  | { status: 'running'; done: number; total: number }
  | { status: 'done'; findings: SolutionFinding[] }
  | { status: 'failed' };

type Options = {
  /** The puzzle's position, and the solution from it. */
  baseFen: string;
  moves: string[];
  /** The position on the board, which the candidates are for. */
  viewedFen: string;
};

const SEARCHING: LiveAnalysis = { status: 'searching', analysis: null };

/**
 * Stockfish beside the puzzle author: the best moves in the position on the
 * board, and on request a review of the whole solution.
 *
 * Off until the author turns it on, since it downloads 7 MB and uses the
 * device's processor. Everything runs in the browser and nothing is stored.
 *
 * Both results are kept together with what they are about and hidden once
 * that is no longer on screen, so candidates are never offered for a position
 * they were not found in.
 */
export function useSolutionEngine({ baseFen, moves, viewedFen }: Options) {
  const [analyzer, setAnalyzer] = useState<PositionAnalyzer | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [live, setLive] = useState<{ fen: string; value: LiveAnalysis } | null>(null);
  const [review, setReview] = useState<{ line: string; value: SolutionReview } | null>(null);
  const reviewAbort = useRef<AbortController | null>(null);

  const line = [baseFen, ...moves].join('|');

  // Turned off, or the step left.
  useEffect(() => () => analyzer?.destroy(), [analyzer]);

  function toggle() {
    setLive(null);
    setAnalyzer(analyzer ? null : createPositionAnalyzer());
  }

  function retry() {
    setLive(null);
    setAttempt((n) => n + 1);
  }

  useEffect(() => {
    if (!analyzer || !viewedFen) return;
    const controller = new AbortController();
    const show = (value: LiveAnalysis) => setLive({ fen: viewedFen, value });

    void analyzer
      .analyze(viewedFen, {
        signal: controller.signal,
        onUpdate: (analysis) => show({ status: 'searching', analysis }),
      })
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.ok) show({ status: 'done', analysis: result.value });
        else if (result.error.kind === 'unanalyzable') show({ status: 'unanalyzable' });
        else show({ status: 'failed' });
      });
    return () => controller.abort();
  }, [analyzer, viewedFen, attempt]);

  // A review of a line that has changed, or whose engine is gone, is over.
  useEffect(() => () => reviewAbort.current?.abort(), [analyzer, line]);

  const startReview = useCallback(async () => {
    if (!analyzer) return;
    reviewAbort.current?.abort();
    const controller = new AbortController();
    reviewAbort.current = controller;
    const show = (value: SolutionReview) => setReview({ line, value });

    const fens = validateFen(baseFen) ? replayMoves(moves, baseFen).map(({ fen }) => fen) : [];
    // A draft written elsewhere may hold a move that cannot be played.
    if (fens.length !== moves.length + 1) {
      show({ status: 'failed' });
      return;
    }

    const positions: ReviewPosition[] = [];
    for (const fen of fens) {
      show({ status: 'running', done: positions.length, total: fens.length });
      const result = await analyzer.analyze(fen, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!result.ok) {
        show({ status: 'failed' });
        return;
      }
      positions.push({ fen, outcome: result.value });
    }
    show({ status: 'done', findings: reviewSolution(moves, positions) });
  }, [analyzer, baseFen, moves, line]);

  return {
    enabled: analyzer !== null,
    toggle,
    live: live?.fen === viewedFen ? live.value : SEARCHING,
    retry,
    review: analyzer && review?.line === line ? review.value : null,
    startReview,
  };
}

export type SolutionEngine = ReturnType<typeof useSolutionEngine>;
