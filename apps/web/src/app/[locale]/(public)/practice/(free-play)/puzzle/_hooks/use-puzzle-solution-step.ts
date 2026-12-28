'use client';

import { useEffect, useRef, useState } from 'react';

import { useUnsavedChanges } from '@/_hooks/useUnsavedChanges';
import { useRouter } from '@/i18n/routing';
import { useLatestRef } from '@blindfold-chess/features/common/client';
import { flushSync } from 'react-dom';

import { stringArraysEqual } from '../_lib/string-arrays-equal';
import { useMoveSubmitLabels } from './use-move-submit-labels';
import { usePuzzleSolutionMoves } from './use-puzzle-solution-moves';

/** The draft fields the solution step itself reads and edits. */
export type SolutionStepDraft = {
  fen: string;
  moves: string[];
  notes: string[];
  flipped: boolean;
};

type Options<T extends SolutionStepDraft> = {
  /**
   * Read this step's draft from sessionStorage. `null` (direct URL hit, or
   * a cleared/corrupt slot) bounces the user to `missingDraftPath` — the
   * solution step always requires a position-step visit first.
   */
  read: () => T | null;
  /**
   * Where a missing draft bounces to. A function is called at bounce time,
   * after `read`, so a caller can build the path from what `read` found in
   * the URL (the create flow keeps `?draft=`).
   */
  missingDraftPath: string | (() => string);
  /** Persist the draft with the current moves/notes merged in. */
  write: (draft: T, moves: string[], notes: string[]) => boolean;
  /**
   * The position step's route, pushed by `handleBack` after persisting. A
   * function is called at that moment, when `beforeNavigate` may have created
   * the draft it names.
   */
  backPath: string | (() => string);
  /** Mirrors the position form's guest-gate escape hatch. */
  disableUnsavedGuard?: boolean;
  draftWriteFailedMessage: string;
  /**
   * Awaited before the draft is written and the step is left, by Back
   * (`'back'`) and by `persistAndNavigate` (`'continue'`); resolving `false`
   * cancels the move. The moves and notes written afterwards are the ones on
   * screen when the move started, which is what `beforeNavigate` saw.
   *
   * The create flow passes its server draft's `flush` here. A draft is saved
   * five seconds after each change and again on every step move. The step
   * move matters because a draft continued on another device must open with
   * what was on screen when the author moved on, not with the last autosave;
   * and a save that did not reach the server has to stop Continue, because
   * the last step publishes the server's copy. Whether a failed save also stops
   * Back is the caller's call. Omitted (the edit flow, a guest's create
   * form), both moves write and navigate synchronously, as they always have.
   */
  beforeNavigate?: (move: 'back' | 'continue') => Promise<boolean>;
};

/**
 * Shared solution-step flow logic for the create and edit forms: hydrates
 * the step from its sessionStorage draft on mount (bouncing back to the
 * position step when none exists), owns the solution-move entry state and
 * the board flip, and persists moves/notes back into the draft before any
 * intra-wizard navigation so a Back round-trip never loses data by itself.
 */
export function usePuzzleSolutionStep<T extends SolutionStepDraft>({
  read,
  missingDraftPath,
  write,
  backPath,
  disableUnsavedGuard = false,
  draftWriteFailedMessage,
  beforeNavigate,
}: Options<T>) {
  const router = useRouter();
  const moveSubmitLabels = useMoveSubmitLabels();

  const [draft, setDraft] = useState<T | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  // While `beforeNavigate` runs: the step's buttons wait for it.
  const [navigating, setNavigating] = useState(false);

  const solution = usePuzzleSolutionMoves({ baseFen: draft?.fen ?? '', moveSubmitLabels });

  // Baseline moves/notes as of hydration — dirty-check compares against
  // this, not against empty, so re-entering this step with an already
  // populated draft doesn't immediately read as "unsaved changes."
  const initialMovesRef = useRef<string[]>([]);
  const initialNotesRef = useRef<string[]>([]);

  // `didHydrate` + the read ref keep this a strict once-on-mount handshake
  // (same rationale as usePositionDraftHydration): remounts or `router`
  // identity changes must not re-hydrate over in-progress edits.
  const didHydrate = useRef(false);
  const readRef = useLatestRef(read);

  useEffect(() => {
    if (didHydrate.current) return;
    didHydrate.current = true;
    const d = readRef.current();
    if (!d) {
      router.replace(
        typeof missingDraftPath === 'function' ? missingDraftPath() : missingDraftPath
      );
      return;
    }
    setDraft(d);
    solution.setMoves(d.moves);
    solution.setNotes(d.notes);
    setFlipped(d.flipped);
    initialMovesRef.current = d.moves;
    initialNotesRef.current = d.notes;
    setHydrated(true);
    // oxlint-disable-next-line react/exhaustive-deps
  }, [router]);

  const solutionChanged =
    hydrated &&
    (!stringArraysEqual(solution.moves, initialMovesRef.current) ||
      !stringArraysEqual(solution.notes, initialNotesRef.current));
  const isDirty = !submitted && solutionChanged;

  const { isBlocking, confirm, cancel } = useUnsavedChanges({
    isDirty: disableUnsavedGuard ? false : isDirty,
  });

  /**
   * Flip `submitted` (relaxing the unsaved-changes guard) synchronously,
   * then navigate. Used directly by callers whose exit isn't a draft write
   * (the edit flow's save-to-server), and by `persistAndNavigate` below.
   */
  function finishNavigation(path: string) {
    flushSync(() => setSubmitted(true));
    router.push(path);
  }

  function writeAndFinish(path: string | (() => string), moves: string[], notes: string[]) {
    if (!draft || !write(draft, moves, notes)) {
      setError(draftWriteFailedMessage);
      return;
    }
    finishNavigation(typeof path === 'function' ? path() : path);
  }

  function navigate(path: string | (() => string), move: 'back' | 'continue') {
    setError(null);
    const moves = solution.moves;
    const notes = solution.notes;
    if (!beforeNavigate) {
      writeAndFinish(path, moves, notes);
      return;
    }
    setNavigating(true);
    void beforeNavigate(move).then(
      (ok) => {
        setNavigating(false);
        if (ok) writeAndFinish(path, moves, notes);
      },
      () => setNavigating(false)
    );
  }

  /** Persist the current moves/notes into the draft, then navigate; on a
   * failed write, surface the error and stay put. `path` may be a function,
   * for the same reason as `backPath`. */
  function persistAndNavigate(path: string | (() => string)) {
    navigate(path, 'continue');
  }

  function handleBack() {
    navigate(backPath, 'back');
  }

  return {
    /** `false` until the draft has hydrated — render a skeleton meanwhile. */
    ready: hydrated && draft !== null,
    draft,
    flipped,
    toggleFlip: () => setFlipped((prev) => !prev),
    solution,
    error,
    setError,
    /** `true` while `beforeNavigate` runs. Always `false` without it. */
    pending: navigating,
    /** Set right before this step's own navigation, which no guard should stop. */
    submitted,
    isBlocking,
    confirmLeave: confirm,
    cancelLeave: cancel,
    handleBack,
    persistAndNavigate,
    finishNavigation,
  };
}

/**
 * What a solution-step form consumes from this hook, with the draft widened
 * to the fields the step itself touches. Lets `PuzzleSolutionFormBody` accept
 * the create and edit hooks interchangeably without being generic over a
 * draft shape it never reads.
 */
export type PuzzleSolutionStepApi = ReturnType<typeof usePuzzleSolutionStep<SolutionStepDraft>>;
