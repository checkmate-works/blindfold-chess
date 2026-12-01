'use client';

import { useState } from 'react';

import { useSafeLocale as useLocale } from '@/i18n/use-safe-locale';
import { computeSquareColor, isValidSquare } from '@blindfold-chess/features/common';
import {
  type DiagramKind,
  diagramStatus,
  diagramText,
  diagramView,
  initialDiagramState,
  pieceSymbols,
  selectSquare,
  squares,
} from '@blindfold-chess/features/learn-diagrams';
import { ChessPieceIcon } from '@blindfold-chess/icons';
import type { PieceType } from '@blindfold-chess/types';

/** The same lesson and interaction rules as native; only the controls differ. */
export function LearnDiagram({ kind }: { kind: DiagramKind }) {
  const locale = useLocale();
  const [state, setState] = useState(initialDiagramState);
  const t = diagramText(locale);
  const view = diagramView(kind, state);
  const ordered = state.flipped ? [...squares].reverse() : squares;
  return (
    <section className="not-prose my-6 space-y-4 rounded-xl border border-border p-3">
      <h3 className="text-lg font-semibold">{t.title}</h3>
      <p className="text-sm leading-relaxed">{t[kind]}</p>
      <div className="mx-auto grid w-full max-w-[420px] grid-cols-8 overflow-hidden rounded-md">
        {ordered.map((square) => {
          const dark = isValidSquare(square) && computeSquareColor(square) === 'dark';
          const marked = view.targets.includes(square);
          const piece = view.pieces[square];
          const visited = kind === 'tour' ? state.path.indexOf(square) : -1;
          const selected = kind !== 'memory' && !state.hidden && state.selected === square;
          return (
            <button
              key={square}
              type="button"
              disabled={state.hidden}
              aria-label={`${square}${piece ? ` ${pieceSymbols[piece]}` : ''}${marked ? `, ${t.targets}` : ''}`}
              aria-pressed={selected}
              onClick={() => setState((s) => selectSquare(kind, s, square))}
              className="relative flex aspect-square items-center justify-center focus-visible:z-10 focus-visible:outline focus-visible:outline-4 focus-visible:outline-blue-600"
              style={{
                backgroundColor: selected
                  ? '#facc15'
                  : kind === 'fen' && marked
                    ? '#e7c86e'
                    : dark
                      ? '#b58863'
                      : '#f0d9b5',
                color: '#111827',
                boxShadow: selected ? 'inset 0 0 0 3px #854d0e' : undefined,
              }}
            >
              {piece ? (
                <span aria-hidden="true" className="w-4/5">
                  <ChessPieceIcon
                    type={piece.toLowerCase() as PieceType}
                    color={piece === piece.toUpperCase() ? 'w' : 'b'}
                    size={40}
                    className="h-auto w-full"
                  />
                </span>
              ) : marked ? (
                <span className="h-3 w-3 rounded-full border-2 border-white bg-cyan-900" />
              ) : visited >= 0 ? (
                <span className="rounded bg-white px-1 text-xs">{visited + 1}</span>
              ) : null}
              <span aria-hidden="true" className="absolute bottom-0 right-0.5 text-[9px]">
                {square}
              </span>
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="text-sm leading-relaxed">
        {diagramStatus(kind, state, locale)}
      </p>
      {kind === 'fen' && (
        <p className="break-all font-mono text-sm">rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR</p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="min-h-11 rounded-lg border border-border px-4 py-2"
          onClick={() =>
            setState((s) =>
              kind === 'memory' ? { ...s, hidden: !s.hidden } : { ...s, flipped: !s.flipped }
            )
          }
        >
          {kind === 'memory' ? (state.hidden ? t.reveal : t.hide) : t.flip}
        </button>
        <button
          type="button"
          className="min-h-11 rounded-lg px-4 py-2 text-link"
          onClick={() => setState(initialDiagramState)}
        >
          {t.reset}
        </button>
      </div>
    </section>
  );
}
