'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import NextLink from 'next/link';

import { Button, ProgressBar } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';
import { appliedPliesAt } from '@blindfold-chess/features/game-play';
import { sideToPieceColor } from '@blindfold-chess/types';
import type { AlgebraicNotation, Side } from '@blindfold-chess/types';
import { FaArrowRight, FaCheck, FaQuestionCircle, FaSpinner } from 'react-icons/fa';

import { BoardViewModal } from '@/app/[locale]/(public)/games/play/_components/BoardViewModal';
import { MidGameSettingsModal } from '@/app/[locale]/(public)/games/play/_components/MidGameSettingsModal';
import { usePeekState } from '@/app/[locale]/(public)/games/play/_hooks/use-peek-state';
import { useQuickPeekModal } from '@/app/[locale]/(public)/games/play/_hooks/use-quick-peek-modal';
import { ACTION_ROW_CONTAINER_CLASSES } from '@/app/[locale]/(public)/games/play/_lib';
import { ConfirmationModal } from '@/app/[locale]/_components/ConfirmationModal';
import { MoveInputPanel } from '@/app/[locale]/_components/MoveInputPanel';
import { TEXT_LINK_CLASSES, TEXT_LINK_MUTED_CLASSES } from '@/app/[locale]/_lib/link-classes';

import { useRecallGame } from '../_hooks';
import { useOpponentMoveAnnouncement } from '../_hooks/use-opponent-move-announcement';
import { useRecallBoardViews } from '../_hooks/use-recall-board-views';
import { useRecallParentReporting } from '../_hooks/use-recall-parent-reporting';
import { useRecallPreferences } from '../_hooks/use-recall-preferences';
import type { MoveLogEntry } from '../_lib';
import {
  AUTO_FILL_ALL_THRESHOLD,
  DONT_KNOW_PROMPT_THRESHOLD,
  computeRecallStats,
  countCurrentMoveMistakes,
  resolveModalPosition,
} from '../_lib';
import {
  type RecallFeedbackType,
  formatRecallFeedbackMessage,
  toRecallFeedbackTitleText,
} from '../_lib/recall-feedback';
import { RecallMovesPanel } from './RecallMovesPanel';
import { RecallSummary } from './RecallSummary';

/**
 * Move-feedback surfaced in the page title (mirrors the in-game play screen,
 * which shows live status as the H1). `tone` drives the title color.
 */
export type RecallFeedback = {
  tone: RecallFeedbackType;
  text: string;
};

/**
 * Recall's preferences are ephemeral (never persisted — see
 * useRecallPreferences), so there is no peek-count ledger for `usePeekState`
 * to record into, unlike play's `MoveOperationLog.peekCount`.
 */
const noOpRecordPeek = () => {};

type Props = {
  pgn: string;
  /** Pre-parsed SAN move list, taking precedence over `pgn` when present. See `useRecallInit`. */
  moves?: AlgebraicNotation[];
  playerColor: Side;
  autoOpponent: boolean;
  initialOffset?: number;
  startingFen?: string;
  /**
   * Saved-game id (from the recall deep-link). Used to seed the initial
   * board/input settings from the game's `gamePreferences` snapshot.
   */
  gameId?: string;
  /**
   * Validated same-origin path the summary's back link returns to; set by
   * the mid-game recall entry, absent for the finished-game / paste-PGN flows.
   */
  returnTo?: string;
  /**
   * Reports the latest move feedback up to the page title owner so it can be
   * rendered in the `PageTitle` slot (like the play screen surfaces its move
   * status there). Null clears the title back to the page name.
   */
  onFeedbackChange?: (feedback: RecallFeedback | null) => void;
  /**
   * Reports whether the review has been completed, so the page owner can hide
   * chrome that only makes sense mid-review (e.g. the help tour, whose targets
   * are gone once the summary replaces the input/settings/moves panels).
   */
  onCompletedChange?: (completed: boolean) => void;
  /**
   * Restart the review from the beginning (parent remounts the game). Carries
   * the auto-opponent toggle as it stands now, so the remounted run can start
   * from it instead of the value this run was mounted with.
   */
  onRestart?: (current: { autoOpponent: boolean }) => void;
};

export function RecallClient({
  pgn,
  moves,
  playerColor,
  autoOpponent: initialAutoOpponent,
  initialOffset = 0,
  startingFen,
  gameId,
  returnTo,
  onFeedbackChange,
  onCompletedChange,
  onRestart,
}: Props) {
  const t = useTranslations('recall');

  const {
    gameProgress,
    boardState,
    moveInput,
    moveLog,
    settings,
    navigation,
    actions,
    formattedPgn,
  } = useRecallGame({
    pgn,
    moves,
    playerColor,
    autoOpponent: initialAutoOpponent,
    initialOffset,
    startingFen,
  });

  // Recall's ephemeral local preferences (seeded from the saved game's
  // snapshot, never written back) — see useRecallPreferences.
  const {
    preferences,
    updatePreferences,
    handlePerGamePrefChange,
    initialPlaySettings,
    preferenceChangeLog,
  } = useRecallPreferences({
    gameId,
    currentMoveIndex: gameProgress.currentMoveIndex,
  });

  // UI-only state (modal visibility)
  const [showAnalyzeAllConfirm, setShowAnalyzeAllConfirm] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const { currentFen, displayFen, currentLastMove, gamePositions } = boardState;
  const { isCompleted, totalMoves, progress, originalMoves } = gameProgress;

  const recallStats = computeRecallStats(moveLog.entries);
  // After repeated wrong attempts on the same move, offer the answer next to
  // the input (see DONT_KNOW_PROMPT_THRESHOLD for why this is not a modal).
  const offerAnswer = countCurrentMoveMistakes(moveLog.entries) >= DONT_KNOW_PROMPT_THRESHOLD;
  // On a phone the board plus the on-screen move keypad fill the viewport, so
  // the action row can sit just below the fold even though it follows the
  // input directly (measured at 375x812: keypad ends at 967px, the row at
  // 1055px). Bring the offer into view when it appears; `nearest` scrolls
  // only as far as needed and not at all when it is already visible. This
  // fires right after a submit, never while a move is being keyed in.
  const actionRowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (offerAnswer) actionRowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [offerAnswer]);

  // Revisit a stumbled move from the completion summary: open a quick-peek
  // modal previewing that position, matching games/play/result's "By Move"
  // strip. Same hook as GameReview's — an independent nav so opening it never
  // disturbs the live board's own position, plus the "commit to live" action
  // behind the modal footer's "Open this position".
  const lastMoveAt = useCallback(
    (position: number) =>
      gamePositions[appliedPliesAt(position, originalMoves.length)]?.lastMove ?? null,
    [gamePositions, originalMoves.length]
  );
  const quickPeek = useQuickPeekModal({
    notationMoves: originalMoves,
    startingFen,
    lastMoveAt,
    navigateToPosition: navigation.navigateToPosition,
  });
  const openQuickPeek = useCallback(
    (entry: MoveLogEntry) => quickPeek.openAtMove(resolveModalPosition(entry, moveLog.entries)),
    [quickPeek, moveLog.entries]
  );

  const boardFen = displayFen || currentFen;
  const sideToMove = isBlackToMoveFromFen(boardFen) ? 'black' : 'white';
  // Recall now mirrors play's blindfold semantics exactly: `boardVisibility`
  // (always/peek/never) drives the same mask/peek overlay as the play
  // screen, and `showOwnPieces` / `showOpponentPieces` / `pawnHideMode` pass
  // straight through from `preferences` — a blindfold game reviewed here
  // re-hides what the game itself hid, since recall is a memory exercise
  // (the reviewer enters both sides' moves) rather than a passive replay.
  // See the `usePeekState` wiring below for the mask itself. The reviewer
  // enters BOTH sides' moves, so the board is `movablePieces="side-to-move"`.
  const { boardMasked, handleRevealBoard, remask } = usePeekState({
    boardVisibility: preferences.boardVisibility,
    recordPeek: noOpRecordPeek,
  });
  // Re-mask after every committed move, mirroring play's remask() calls at
  // its move-commit sites. Recall funnels moves through four paths (correct
  // guess, "don't know", auto-opponent, and the analyze-all bulk fill) that
  // all advance `currentMoveIndex` exactly once per commit, so watching it
  // here covers all four without touching each call site individually.
  useEffect(() => {
    remask();
  }, [gameProgress.currentMoveIndex, remask]);
  // The completion/summary view — including a position adopted from the
  // quick-peek modal's "Open this position" — always shows the board
  // unmasked, mirroring play's separate `finishedBoardView`, which never
  // re-hides a finished game. The finished board view below renders with no
  // mask at all, so this gate only needs to cover the in-progress view (the
  // `!isCompleted` term guards the one render where completion flips
  // mid-session while the mask is still up).
  const isBoardMaskActive = !isCompleted && boardMasked;

  // Announce the opponent's auto-filled move (from "Auto-fill opponent's
  // moves") via an on-board chip, mirroring games/play's AiReplyChip.
  const {
    notation: opponentMoveNotation,
    active: opponentChipActive,
    dismiss: dismissOpponentChip,
  } = useOpponentMoveAnnouncement({
    entries: moveLog.entries,
    durationMs: preferences.aiReplyDuration,
  });
  // Only surface the chip while masked — once the board is visible the
  // opponent's move is already readable on the board itself (same reasoning
  // as AiReplyChip's own gating on the play screen).
  const showOpponentChip = isBoardMaskActive;
  // Revealing the board (peek) also dismisses the chip: once the board is
  // visible again there's no need for the announcement.
  const handleReveal = useCallback(() => {
    handleRevealBoard();
    dismissOpponentChip();
  }, [handleRevealBoard, dismissOpponentChip]);

  const canBoardInput =
    !isCompleted &&
    !moveInput.isAnalyzingAll &&
    navigation.currentPosition === -1 &&
    settings.isPlayerTurn &&
    !isBoardMaskActive;

  // The two board views (in-progress: mask + input + settings gear;
  // finished: revealed/as-played toggle) — see useRecallBoardViews for why
  // the gear must not survive completion.
  const { inProgressBoardView, finishedBoardView, finishedPreferences, finishedHiddenPieceStyle } =
    useRecallBoardViews({
      boardFen,
      playerColor,
      lastMove: navigation.currentPosition === -1 ? currentLastMove : null,
      preferences,
      originalMovesLength: originalMoves.length,
      currentPosition: navigation.currentPosition,
      formattedPgn,
      navigation,
      boardMaskActive: isBoardMaskActive,
      maskDismissable: !isCompleted && preferences.boardVisibility === 'peek',
      onReveal: handleReveal,
      canBoardInput,
      onSubmitMove: actions.handleSubmitMove,
      onOpenSettings: () => setShowSettings(true),
      showOpponentChip,
      opponentChipActive,
      opponentMoveNotation,
    });

  // The last move's result, as a localized sentence for the inline error slot
  // and as the ⚠-prefixed page-title form (see recall-feedback).
  const feedback = moveInput.lastFeedback;
  const feedbackMessage = feedback ? formatRecallFeedbackMessage(feedback, t) : null;
  const feedbackIsError = feedback?.type === 'incorrect';

  // Report the feedback (for the PageTitle slot) and completion (to hide the
  // help tour) up to the page owner.
  useRecallParentReporting({
    feedbackTone: feedback?.type ?? null,
    feedbackText:
      feedback && feedbackMessage
        ? toRecallFeedbackTitleText(feedback.type, feedbackMessage)
        : null,
    isCompleted,
    onFeedbackChange,
    onCompletedChange,
  });

  return (
    <div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Progress Bar, Board, Input, Actions */}
        <div className="lg:col-span-2" ref={quickPeek.boardColumnRef}>
          <div className="border border-border rounded-lg p-4">
            <div className="flex flex-col gap-6">
              {/* Progress Bar */}
              <ProgressBar current={progress} total={totalMoves} />

              {/* Board (always present; blindfold mask driven by boardVisibility, same as play) */}
              {isCompleted ? finishedBoardView : inProgressBoardView}

              {!isCompleted ? (
                <>
                  {/* Loading indicator during "Analyze All" */}
                  {moveInput.isAnalyzingAll ? (
                    <div className="py-8 text-center">
                      <div className="flex items-center justify-center gap-2 text-muted-foreground">
                        <FaSpinner className="w-4 h-4 animate-spin" />
                        <span className="text-sm">{t('analyzing')}</span>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Move Input */}
                      <div data-tour-id="recall-input" className="flex flex-col gap-6">
                        <MoveInputPanel
                          preferences={preferences}
                          updatePreferences={updatePreferences}
                          currentFen={boardFen}
                          moveInput={moveInput.value}
                          onMoveInputChange={moveInput.setValue}
                          error={feedbackIsError ? feedbackMessage : null}
                          onErrorClear={moveInput.clearFeedback}
                          onSubmit={actions.handleSubmitMove}
                          inputPlaceholder={t('inputMove')}
                          selectPlaceholder={t('selectMove')}
                          toggleTitle={t('switchInputMode')}
                          playerColor={sideToPieceColor(sideToMove)}
                          showInlineError={false}
                          success={feedback?.type === 'correct'}
                        />
                      </div>

                      {/* Action Buttons — directly under the input, above the
                          auto-opponent toggle, so the way out of a move the
                          reviewer cannot recall is in the same view as the
                          input rather than a scroll below it. */}
                      {/* scroll-mb clears the fixed mobile bottom nav when the
                          offer is scrolled into view. */}
                      <div
                        ref={actionRowRef}
                        className="flex flex-col items-center gap-2 scroll-mb-20"
                      >
                        {/* Always mounted so the live region exists before
                            its text does; screen readers only announce
                            changes inside a region they already know. */}
                        <p role="status" className="text-sm text-muted-foreground empty:hidden">
                          {offerAnswer ? t('dontKnowPrompt') : null}
                        </p>
                        <div className={ACTION_ROW_CONTAINER_CLASSES}>
                          <span data-tour-id="recall-dont-know" className="inline-flex">
                            <Button
                              variant={offerAnswer ? 'primary' : 'secondary'}
                              onClick={actions.handleDontKnow}
                              icon={<FaQuestionCircle className="w-4 h-4" />}
                              className="px-4 py-2"
                            >
                              <span
                                className={
                                  settings.dontKnowCount >= AUTO_FILL_ALL_THRESHOLD && !offerAnswer
                                    ? 'hidden md:inline'
                                    : ''
                                }
                              >
                                {offerAnswer ? t('revealAnswer') : t('dontKnow')}
                              </span>
                            </Button>
                          </span>
                          {settings.dontKnowCount >= AUTO_FILL_ALL_THRESHOLD && (
                            <button
                              onClick={() => setShowAnalyzeAllConfirm(true)}
                              className="px-4 py-2 border border-border rounded-md hover:bg-muted flex items-center gap-2"
                            >
                              <FaCheck className="w-4 h-4" />
                              {t('autoFillAll')}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Auto-opponent toggle (recall-specific) */}
                      <div className="flex flex-col gap-2">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={settings.autoOpponent}
                            onChange={(e) => settings.setAutoOpponent(e.target.checked)}
                            className="w-4 h-4 rounded border-border"
                          />
                          <span className="text-sm text-muted-foreground">
                            {t('autoOpponentMoves')}
                          </span>
                        </label>
                      </div>
                    </>
                  )}

                  {/* Mid-game entry: an "actually, back to the game" exit,
                      in the same slot the play screen keeps its Save-and-Exit
                      link (centered muted text under the action row). Nothing
                      is lost by leaving — the review is rebuilt from the game
                      any time. Locale-prefixed path, so next/link (the i18n
                      Link would double the locale). */}
                  {returnTo && (
                    <div className="text-center">
                      <NextLink href={returnTo} className={`text-sm ${TEXT_LINK_MUTED_CLASSES}`}>
                        {t('backToGame')}
                      </NextLink>
                    </div>
                  )}
                </>
              ) : (
                /* Completion: recall report + stumble review + next actions */
                <RecallSummary
                  stats={recallStats}
                  entries={moveLog.entries}
                  onEntryClick={openQuickPeek}
                  onRestart={() => onRestart?.({ autoOpponent: settings.autoOpponent })}
                  gameId={gameId}
                  returnTo={returnTo}
                  initialPlaySettings={initialPlaySettings}
                  preferenceChangeLog={preferenceChangeLog}
                  startingFen={startingFen}
                  onSelectMove={quickPeek.openAtMove}
                />
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-1 flex flex-col gap-8">
          <RecallMovesPanel
            formattedPgn={formattedPgn}
            moves={gameProgress.userMoves}
            currentPosition={navigation.currentPosition}
            originalMovesLength={originalMoves.length}
            currentFen={currentFen}
            displayFen={displayFen}
            startingFen={startingFen}
            onNavigateToPosition={navigation.navigateToPosition}
            onNavigateToStart={navigation.navigateToStart}
            onNavigatePrevious={navigation.navigatePrevious}
            onNavigateNext={navigation.navigateNext}
            onNavigateToEnd={navigation.navigateToEnd}
          />
        </div>
      </div>

      {/* Settings Modal — reuses the in-game settings form. Edits update the
          local preferences only; never persisted, but display-relevant edits
          ARE tracked into an in-memory preferenceChangeLog for the summary's
          Change Log (see useRecallPreferences). */}
      <MidGameSettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        preferences={preferences}
        onPerGamePrefChange={handlePerGamePrefChange}
      />

      {/* Quick-peek modal — previews a stumbled move's position without
          disturbing the live board, matching games/play/result's "By Move"
          strip. The footer's "Open this position" adopts the previewed
          position onto the live board, same as GameReview's own commit. */}
      <BoardViewModal
        isOpen={quickPeek.isOpen}
        onClose={quickPeek.close}
        fen={quickPeek.nav.displayFen ?? quickPeek.nav.latestFen}
        playerSide={playerColor}
        lastMove={quickPeek.lastMove}
        // The modal only opens from the completion summary, so it follows the
        // finished board's reveal ⇄ as-played state — a revealed main board
        // with still-hidden previews would read as a bug.
        preferences={isCompleted ? finishedPreferences : preferences}
        hiddenPieceStyle={isCompleted ? finishedHiddenPieceStyle : 'absent'}
        movesLength={originalMoves.length}
        currentPosition={quickPeek.nav.currentPosition}
        formattedPgn={formattedPgn}
        onNavigateToStart={quickPeek.nav.navigateToStart}
        onNavigatePrevious={quickPeek.nav.navigatePrevious}
        onNavigateNext={quickPeek.nav.navigateNext}
        onNavigateToEnd={quickPeek.nav.navigateToEnd}
        onNavigateToPosition={quickPeek.nav.navigateToPosition}
        footer={
          <button
            type="button"
            onClick={quickPeek.commit}
            className={`flex w-full items-center justify-center gap-1.5 text-sm font-medium ${TEXT_LINK_CLASSES}`}
          >
            {t('openPosition')}
            <FaArrowRight className="h-3 w-3" aria-hidden />
          </button>
        }
      />

      {/* Auto Fill All Confirmation Modal */}
      <ConfirmationModal
        isOpen={showAnalyzeAllConfirm}
        onCancel={() => setShowAnalyzeAllConfirm(false)}
        onConfirm={() => {
          setShowAnalyzeAllConfirm(false);
          actions.handleAnalyzeAll();
        }}
        title={t('confirmAutoFillAllTitle')}
        message={t('confirmAutoFillAllMessage')}
        confirmText={t('autoFillAll')}
        cancelText={t('cancel')}
      />
    </div>
  );
}
