'use client';

import { useRef, useState } from 'react';

import { useSubmitError } from '@/_hooks/useSubmitError';
import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { validateMoveSequence } from '@blindfold-chess/features/chess-core';
import { flushSync } from 'react-dom';

import type { useFenBoardEditor } from '../../_hooks/use-fen-board-editor';
import { type PuzzlePositionField, validatePuzzlePosition } from '../_lib/validate-puzzle-form';

type BoardEditor = ReturnType<typeof useFenBoardEditor>;

type Options = {
  board: BoardEditor;
  /**
   * Solution moves/notes carried through this step untouched — seeded from
   * the edit flow's DB row, or the create flow's fork/injection payload.
   * They are only displayed downstream and used to detect whether the
   * position changed under them (see `handleContinue`).
   */
  initialMoves?: string[];
  initialNotes?: string[];
  /** The FEN `initialMoves` are valid against. */
  initialFen?: string;
  /**
   * Keep the moves, without asking, when they can also be played from the
   * changed position. The edit flow does: a pawn moved out of the way leaves
   * a published solution as it was. The create flow asks about every change,
   * since its next step is the solution either way.
   */
  keepPlayableSolution?: boolean;
  /**
   * Persist the whole step payload to sessionStorage (a closure over the
   * caller's field state), receiving the moves/notes to carry through.
   * Returns `false` on write failure (quota / private mode) — the hook then
   * surfaces `draftWriteFailedMessage` and stays on the form, since
   * navigating to a step that would immediately bounce back is worse UX.
   */
  writeDraft: (moves: string[], notes: string[]) => boolean;
  /**
   * Route pushed after a successful draft write. A function is called at that
   * moment, when `beforeNavigate` may have created the draft it names, with
   * the moves that were written.
   */
  nextPath: string | ((moves: string[]) => string);
  draftWriteFailedMessage: string;
  /**
   * Awaited after the step is validated (and any position-changed
   * confirmation accepted) and before the hand-off slot is written;
   * resolving `false` cancels the move and the form stays as it is.
   *
   * The create flow passes its server draft's `flush` here. A draft is saved
   * five seconds after each change and again on every step move. The step
   * move matters because a draft continued on another device must open with
   * what was on screen when the author moved on, not with the last autosave;
   * and a save that did not reach the server has to stop the move, because
   * the last step publishes the server's copy, so going on would publish an
   * older revision without any error. Saying why it stopped is the caller's
   * job. Omitted (the edit flow, a guest's create form), Continue writes
   * the slot and navigates synchronously, as it always has.
   */
  beforeNavigate?: () => Promise<boolean>;
};

/**
 * Shared position-step flow logic for the create and edit forms: holds the
 * carried-through solution moves, runs the "position changed under existing
 * moves" confirmation guard on Continue, and hands off to the solution step
 * via `writeDraft` + navigation.
 */
export function usePuzzlePositionStep({
  board,
  initialMoves = [],
  initialNotes = [],
  initialFen = '',
  keepPlayableSolution = false,
  writeDraft,
  nextPath,
  draftWriteFailedMessage,
  beforeNavigate,
}: Options) {
  const router = useRouter();
  // The field messages live beside the field labels, which
  // `PuzzlePositionFields` reads from the `create` namespace in both flows.
  const t = useTranslations('practice.puzzle.create');

  const [carriedMoves, setCarriedMoves] = useState<string[]>(initialMoves);
  const [carriedNotes, setCarriedNotes] = useState<string[]>(initialNotes);
  // The FEN `carriedMoves` are valid against. Reassigned via `seedCarried`
  // inside the hydration `apply` callback (not just at declaration) so a
  // restored draft's fen/moves pair is never compared against a stale value.
  const originalFenRef = useRef(initialFen);

  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [positionChangedOpen, setPositionChangedOpen] = useState(false);

  // A rejected position has no text control to focus while the board tab
  // is showing, so it anchors on the position block instead.
  const submitError = useSubmitError<PuzzlePositionField>((field) =>
    field === 'fen' && board.activeTab === 'fen' ? 'fen' : 'position-editor'
  );

  /**
   * Re-seed the carried moves/notes and the FEN they are valid against.
   * Called from draft hydration and from an explicit "start over" reset.
   */
  function seedCarried(moves: string[], notes: string[], fen: string) {
    setCarriedMoves(moves);
    setCarriedNotes(notes);
    originalFenRef.current = fen;
  }

  function writeAndContinue(moves: string[], notes: string[]) {
    if (!beforeNavigate) {
      writeAndPush(moves, notes);
      return;
    }
    void beforeNavigate().then(
      (ok) => {
        if (ok) writeAndPush(moves, notes);
        else setPending(false);
      },
      () => setPending(false)
    );
  }

  function writeAndPush(moves: string[], notes: string[]) {
    const ok = writeDraft(moves, notes);
    if (!ok) {
      setPending(false);
      submitError.report(null, draftWriteFailedMessage);
      return;
    }
    // flushSync ensures the re-render (isDirty -> false) completes before
    // router.push triggers the navigation guard check — otherwise the
    // intentional push would fire the UnsavedChangesDialog.
    flushSync(() => setSubmitted(true));
    router.push(typeof nextPath === 'function' ? nextPath(moves) : nextPath);
  }

  function handleContinue() {
    submitError.clear();
    board.setPositionError(false);

    const invalid = validatePuzzlePosition({
      trimmedFen: board.trimmedFen,
      isFenValid: board.isFenValid,
    });
    if (invalid) {
      submitError.report(invalid.field, t(invalid.key));
      return;
    }

    setPending(true);

    const positionChanged = carriedMoves.length > 0 && board.trimmedFen !== originalFenRef.current;
    const solutionKept =
      keepPlayableSolution && validateMoveSequence(board.trimmedFen, carriedMoves).valid;
    if (positionChanged && !solutionKept) {
      setPositionChangedOpen(true);
      setPending(false);
      return;
    }

    writeAndContinue(carriedMoves, carriedNotes);
  }

  function confirmPositionChanged() {
    setPositionChangedOpen(false);
    setPending(true);
    if (beforeNavigate) {
      // Rendered before `beforeNavigate` runs, so what it saves is the
      // confirmed content (the new position with no solution), not the
      // moves the author has just agreed to drop.
      flushSync(() => seedCarried([], [], board.trimmedFen));
    } else {
      seedCarried([], [], board.trimmedFen);
    }
    writeAndContinue([], []);
  }

  function cancelPositionChanged() {
    setPositionChangedOpen(false);
  }

  return {
    carriedMoves,
    carriedNotes,
    seedCarried,
    submitError,
    pending,
    submitted,
    positionChangedOpen,
    handleContinue,
    confirmPositionChanged,
    cancelPositionChanged,
  };
}
