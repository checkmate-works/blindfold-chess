'use client';

import { useState } from 'react';

import { FaChessBoard, FaEraser } from 'react-icons/fa';

import { ConfirmationModal } from '@/app/[locale]/_components/ConfirmationModal';

/** Sized to sit in one row with `FlipBoardButton` (same padding/border). */
const TOOL_BUTTON_CLASSES =
  'inline-flex items-center gap-1.5 p-2 border border-border rounded-md text-sm text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-muted-foreground';

export type ClearBoardLabels = {
  clear: string;
  confirmTitle: string;
  confirmMessage: string;
  confirm: string;
  cancel: string;
};

type Props = {
  boardEmpty: boolean;
  onClear: () => void;
  clearLabels: ClearBoardLabels;
  /** "Starting position"; left out where there is none to offer. */
  loadStart?: {
    onLoad: () => void;
    label: string;
    /** For narrow screens, where the row also holds the other buttons. */
    shortLabel: string;
    /** Why it is off while pieces are on the board. */
    disabledReason: string;
  };
};

/**
 * The tools above an editable board that change what is on it: "Starting
 * position", then "Clear". The app draws the same two in the same place
 * (its `BoardTools`).
 *
 * The starting position loads onto an empty board only, so that it never
 * overwrites pieces already placed; clearing asks first, and is off while
 * there is nothing to clear.
 */
export function BoardTools({ boardEmpty, onClear, clearLabels, loadStart }: Props) {
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {loadStart && (
        <button
          type="button"
          onClick={loadStart.onLoad}
          disabled={!boardEmpty}
          title={boardEmpty ? undefined : loadStart.disabledReason}
          className={TOOL_BUTTON_CLASSES}
        >
          <FaChessBoard className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">{loadStart.label}</span>
          <span className="sm:hidden">{loadStart.shortLabel}</span>
        </button>
      )}
      <button
        type="button"
        onClick={() => setConfirming(true)}
        disabled={boardEmpty}
        className={TOOL_BUTTON_CLASSES}
      >
        <FaEraser className="h-4 w-4" aria-hidden />
        <span>{clearLabels.clear}</span>
      </button>
      <ConfirmationModal
        isOpen={confirming}
        title={clearLabels.confirmTitle}
        message={clearLabels.confirmMessage}
        confirmText={clearLabels.confirm}
        cancelText={clearLabels.cancel}
        confirmVariant="danger"
        onConfirm={() => {
          setConfirming(false);
          onClear();
        }}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
