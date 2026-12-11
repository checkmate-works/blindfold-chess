'use client';

import type { ComponentProps } from 'react';

import { Textarea, fieldErrorProps } from '@/app/_components';
import type { Side } from '@blindfold-chess/types';

import type { BoardAnnotations } from '@/lib/board-annotations/types';

import { BoardFenTabs } from '@/app/[locale]/(public)/practice/(free-play)/_components/BoardFenTabs';
import { PgnDiagnosisHint } from '@/app/[locale]/_components/PgnDiagnosisHint';

import { MoveAnnotationField } from './MoveAnnotationField';
import { RepertoireBoardBuilder } from './RepertoireBoardBuilder';
import type { useMovesEditor } from './use-moves-editor';

/**
 * The element ids of a moves field whose ids start with `prefix`. The form
 * needs them too: its submit lifecycle focuses `group` while the board tab is
 * up (the PGN textarea isn't mounted there) and `pgn` otherwise.
 */
export function repertoireMovesFieldIds(prefix: string) {
  return {
    group: `${prefix}-moves`,
    pgn: `${prefix}-pgn`,
    error: `${prefix}-pgn-error`,
  };
}

type Props = {
  /** Prefix of the field's element ids — see {@link repertoireMovesFieldIds}. */
  idPrefix: string;
  moves: ReturnType<typeof useMovesEditor>;
  /** The repertoire's side — orients the board. */
  side: Side;
  /** Plays a single line on the board instead of a tree of variations. */
  singleLine?: boolean;
  shapes: Record<string, BoardAnnotations>;
  onShapesChange: (positionKey: string, next: BoardAnnotations) => void;
  annotations: Record<string, string>;
  onAnnotationChange: (positionKey: string, next: string) => void;
  /** The submit rejection about the moves, if any. */
  movesError: string | null;
  labels: {
    moves: string;
    inputModeBoard: string;
    inputModePgn: string;
    pgnHelp: string;
    pgnLabel: string;
    pgnPlaceholder?: string;
  };
  /** Size of the PGN textarea, which each form sets to fit its page. */
  pgnTextarea: Pick<ComponentProps<typeof Textarea>, 'rows' | 'inputSize' | 'className'>;
};

/**
 * The moves input of a repertoire form: the same moves entered either as a
 * PGN in a textarea or by playing them on a board (with per-move notes and
 * board markup), over the one `pgn` that {@link useMovesEditor} holds. Used
 * by the import form (a tree of variations) and the line form (one line).
 */
export function RepertoireMovesField({
  idPrefix,
  moves,
  side,
  singleLine,
  shapes,
  onShapesChange,
  annotations,
  onAnnotationChange,
  movesError,
  labels,
  pgnTextarea,
}: Props) {
  const ids = repertoireMovesFieldIds(idPrefix);
  const { pgn, cursor } = moves;

  return (
    /* `id` + `tabIndex` make the whole moves block a focus target: a
       rejection about the moves can land while the board tab is up, where
       there is no textarea to focus. */
    <div
      id={ids.group}
      tabIndex={-1}
      role="group"
      aria-label={labels.moves}
      aria-describedby={movesError && moves.mode === 'board' ? ids.error : undefined}
      className="space-y-2"
    >
      <span className="block text-sm font-medium text-foreground">
        {labels.moves} <span className="text-destructive">*</span>
      </span>
      {/* Same switcher chrome as the chunk / puzzle position editors — here
          the text tab holds a PGN instead of a FEN. */}
      <BoardFenTabs
        activeTab={moves.mode === 'board' ? 'board' : 'fen'}
        onTabChange={(tab) => moves.switchMode(tab === 'board' ? 'board' : 'pgn')}
        boardLabel={labels.inputModeBoard}
        fenLabel={labels.inputModePgn}
      />
      {moves.mode === 'pgn' ? (
        <>
          <p className="text-xs text-muted-foreground">{labels.pgnHelp}</p>
          <Textarea
            id={ids.pgn}
            value={pgn}
            onChange={(e) => moves.setPgn(e.target.value)}
            placeholder={labels.pgnPlaceholder}
            {...pgnTextarea}
            aria-label={labels.pgnLabel}
            invalid={movesError !== null}
            {...fieldErrorProps(ids.error, movesError)}
          />
        </>
      ) : (
        /* Remounts on each switch, re-importing whatever the pgn state holds
           (including a non-standard [FEN] root) — so board → PGN shows the
           serialized moves and PGN → board replays the edited text. */
        <>
          <RepertoireBoardBuilder
            side={side}
            initialPgn={pgn}
            onPgnChange={moves.setPgn}
            singleLine={singleLine}
            onCursorChange={moves.setCursor}
            shapes={shapes}
            onShapesChange={onShapesChange}
          />
          {cursor && (
            <MoveAnnotationField
              moveLabel={cursor.label}
              value={annotations[cursor.positionKey] ?? ''}
              onChange={(next) => onAnnotationChange(cursor.positionKey, next)}
            />
          )}
        </>
      )}
      {/* Outside the mode branch on purpose: board mode is where an
          unreadable PGN is hardest to notice (the builder just shows the
          starting position), so the reason has to be visible there too. It
          doubles as the moves editor's error slot — the submit rejection
          shows here when the live diagnosis has nothing more specific. */}
      <PgnDiagnosisHint pgn={pgn} id={ids.error} fallbackMessage={movesError} />
    </div>
  );
}
