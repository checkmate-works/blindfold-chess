'use client';

import { useId } from 'react';

import { Button } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import {
  toggleKnobClass,
  toggleTrackClass,
} from '@/app/[locale]/_components/toggle-switch-classes';

import type { PuzzleSolutionMoves } from '../_hooks/use-puzzle-solution-moves';
import {
  type LiveAnalysis,
  type SolutionReview,
  useSolutionEngine,
} from '../_hooks/use-solution-engine';
import { formatEvaluation } from '../_lib/format-evaluation';

type Props = {
  baseFen: string;
  solution: PuzzleSolutionMoves;
  /** No move can be added now, so the candidates are only to be read. */
  readOnly: boolean;
};

/**
 * The engine's panel on the solution step: a switch, the best moves in the
 * position on the board (a press adds one to the solution), and a check of
 * the whole solution.
 *
 * What the check finds never stops the author from continuing; the reason is
 * on `reviewSolution`.
 */
export function SolutionEngineAssist({ baseFen, solution, readOnly }: Props) {
  const t = useTranslations('practice.puzzle.create.engine');
  const hintId = useId();
  const engine = useSolutionEngine({
    baseFen,
    moves: solution.moves,
    viewedFen: solution.viewedFen,
  });

  return (
    <section className="rounded-md border border-border">
      <button
        type="button"
        role="switch"
        aria-checked={engine.enabled}
        aria-describedby={hintId}
        onClick={engine.toggle}
        className="flex min-h-11 w-full cursor-pointer touch-manipulation items-center justify-between gap-3 rounded-md px-3 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span>{t('toggle')}</span>
        <span
          aria-hidden="true"
          className={`shrink-0 ${toggleTrackClass('accent', engine.enabled)}`}
        >
          <span className={toggleKnobClass('accent', engine.enabled)} />
        </span>
      </button>
      <p
        id={hintId}
        className={engine.enabled ? 'sr-only' : 'px-3 pb-3 text-xs text-muted-foreground'}
      >
        {t('hint')}
      </p>

      {engine.enabled && (
        <div className="space-y-3 px-3 pb-3">
          {/* The height of three candidates, so that the page below stays put
              while the next position's are being looked for. */}
          <div className="min-h-[9.5rem]">
            <Candidates
              live={engine.live}
              readOnly={readOnly}
              onPick={solution.handleMoveSubmit}
              onRetry={engine.retry}
            />
          </div>
          {solution.moves.length > 0 && (
            <div className="space-y-2 border-t border-border pt-3">
              <Button
                type="button"
                fullWidth
                disabled={engine.review?.status === 'running'}
                onClick={() => void engine.startReview()}
              >
                {t('review')}
              </Button>
              <Review review={engine.review} moves={solution.moves} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Candidates({
  live,
  readOnly,
  onPick,
  onRetry,
}: {
  live: LiveAnalysis;
  readOnly: boolean;
  onPick: PuzzleSolutionMoves['handleMoveSubmit'];
  onRetry: () => void;
}) {
  const t = useTranslations('practice.puzzle.create.engine');

  if (live.status === 'failed') {
    return (
      <div role="alert" className="flex items-center justify-between gap-3 text-sm">
        <span className="text-destructive">{t('failed')}</span>
        <Button type="button" onClick={onRetry}>
          {t('retry')}
        </Button>
      </div>
    );
  }
  if (live.status === 'unanalyzable') {
    return <p className="text-sm text-muted-foreground">{t('unanalyzable')}</p>;
  }
  const { analysis } = live;
  if (analysis === null) {
    return <p className="text-sm text-muted-foreground">{t('analyzing')}</p>;
  }
  if (typeof analysis === 'string') {
    return <p className="text-sm text-muted-foreground">{t('gameOver')}</p>;
  }

  return (
    <div className="space-y-1">
      <ol aria-label={t('candidates')} aria-busy={live.status === 'searching'}>
        {analysis.map((move) => (
          <li key={move.san}>
            <button
              type="button"
              disabled={readOnly}
              onClick={() => onPick(move.san)}
              aria-label={t('addMove', { move: move.san, evaluation: formatEvaluation(move) })}
              className="flex min-h-11 w-full touch-manipulation items-center gap-3 rounded px-1 text-left font-mono text-sm text-foreground enabled:cursor-pointer enabled:hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="w-12 shrink-0 text-right tabular-nums">
                {formatEvaluation(move)}
              </span>
              <span className="shrink-0 font-semibold">{move.san}</span>
              <span className="min-w-0 truncate text-muted-foreground">
                {move.continuation.join(' ')}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">{t('depth', { depth: analysis[0]!.depth })}</p>
    </div>
  );
}

function Review({ review, moves }: { review: SolutionReview | null; moves: string[] }) {
  const t = useTranslations('practice.puzzle.create.engine');

  return (
    <div role="status" className="space-y-2 text-sm">
      {review?.status === 'running' && (
        <p className="text-muted-foreground">
          {t('reviewing', { done: review.done, total: review.total })}
        </p>
      )}
      {review?.status === 'failed' && <p className="text-destructive">{t('reviewFailed')}</p>}
      {review?.status === 'done' && review.findings.length === 0 && (
        <p className="text-foreground">{t('reviewClean')}</p>
      )}
      {review?.status === 'done' && review.findings.length > 0 && (
        <ul className="space-y-1 text-foreground">
          {review.findings.map(({ kind, moveIndex, san }) => (
            <li key={moveIndex}>
              {t(kind, { number: moveIndex + 1, move: moves[moveIndex]!, other: san })}
            </li>
          ))}
        </ul>
      )}
      {review?.status === 'done' && (
        <p className="text-xs text-muted-foreground">{t('reviewNote')}</p>
      )}
    </div>
  );
}
