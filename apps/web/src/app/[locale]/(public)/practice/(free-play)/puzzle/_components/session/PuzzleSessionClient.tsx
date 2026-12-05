'use client';

import { type ReactNode, useMemo, useState } from 'react';

import { Button } from '@/app/_components';
import { Link } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';
import type { SessionState } from '@blindfold-chess/features/puzzle';
import { evaluatePuzzleSubmit, parseSolutionLines } from '@blindfold-chess/features/puzzle';
import { pieceColorToSide } from '@blindfold-chess/types';
import type { AlgebraicNotation, PieceColor } from '@blindfold-chess/types';
import { FaEye, FaEyeSlash } from 'react-icons/fa';

import type { PuzzleSolutionMove } from '@/lib/db/schema/positions';

import { InlineBoardView } from '@/app/[locale]/(public)/games/play/_components/InlineBoardView';
import { MOVE_NAV_SIDE_BUTTON_CLASS } from '@/app/[locale]/(public)/games/play/_components/MoveNavigationRow';
import { PiecesInfo } from '@/app/[locale]/(public)/practice/_components/PiecesInfo';
import { Divider } from '@/app/[locale]/_components/Divider';
import { MoveInputPanel } from '@/app/[locale]/_components/MoveInputPanel';
import { PagePanel } from '@/app/[locale]/_components/PagePanel';
import { PageTitle } from '@/app/[locale]/_components/PageTitle';
import { useGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';

import { usePuzzleBoardFeedback } from '../../_hooks/use-puzzle-board-feedback';
import type { PuzzleFeedbackSource } from '../../_hooks/use-puzzle-board-feedback';
import { usePuzzleCompletion } from '../../_hooks/use-puzzle-completion';
import type { PuzzleSolveHandler } from '../../_hooks/use-puzzle-completion';
import { usePuzzleScroll } from '../../_hooks/use-puzzle-scroll';
import { writePuzzleResult } from '../../_lib/puzzle-result-storage';
import { CircleMarker } from '../CircleMarker';
import { FeedbackChip } from '../FeedbackChip';

type Props = {
  solutions: PuzzleSolutionMove[][];
  positionId: string;
  fen: string;
  positionTitle: string;
  /**
   * Breadcrumb rendered at the bottom of the page panel. Passed as a prop
   * from the server page so locale-aware `<Breadcrumb>` (a server component)
   * doesn't have to cross the client boundary. Mirrors the `games/play`
   * `PlayPageClient` shape where `breadcrumb` is injected the same way.
   */
  breadcrumb: ReactNode;
  /**
   * Takes the solve instead of the default handshake (result-payload write,
   * EXP grant, navigation to `/practice/puzzle/<positionId>/result`). For a
   * puzzle that is not a stored puzzle — the dojo exam grades the player's
   * moves on the server and shows its verdict in place. Omit it and the
   * session behaves exactly as for a stored puzzle.
   */
  onSolve?: PuzzleSolveHandler;
  /**
   * Hide the "show answer" give-up link. That link leads to the stored
   * puzzle's result page, which reveals the solution; an exam has neither
   * the page nor any business revealing its answer. Defaults to `false`.
   */
  hideShowAnswer?: boolean;
};

export function PuzzleSessionClient({
  solutions,
  positionId,
  fen,
  positionTitle,
  breadcrumb,
  onSolve,
  hideShowAnswer = false,
}: Props) {
  const t = useTranslations('practice.puzzle.session');
  const tPlay = useTranslations('play');
  const { preferences, updatePreferences } = useGamePreferences();

  const playerColor: PieceColor = isBlackToMoveFromFen(fen) ? 'b' : 'w';

  // Pre-parse the solution lines once so per-submit matching does not re-split
  // SAN tokens on every keystroke. See `parseSolutionLines` for why a puzzle's
  // player moves are always the even SAN indices.
  const parsedSolutions = useMemo(() => parseSolutionLines(solutions), [solutions]);

  const [session, setSession] = useState<SessionState>({
    currentFen: fen,
    playerMoves: [],
    lockedSolutionIndex: null,
    attempts: [],
    lastOpponentMove: null,
  });
  const [moveInput, setMoveInput] = useState('');
  const [peekCount, setPeekCount] = useState(0);
  // Whether the board is out from under its cover. Opening it is a peek;
  // covering it again is free, and it stays open across right moves, so a
  // player solving on the board pays one peek for the whole line.
  const [revealed, setRevealed] = useState(false);
  const [flipped, setFlipped] = useState(playerColor === 'b');

  function revealBoard() {
    setPeekCount((c) => c + 1);
    setRevealed(true);
  }

  /**
   * The transient presentation state machine: the submit-feedback chip
   * (auto-cleared after its CSS animation) and the board view whose opponent
   * reply lands a beat after the player's move. `boardView` drives only what
   * the board paints; `session.currentFen` stays the logical position for
   * move-input legality. The success path shows no red chip on purpose — the
   * PageTitle's "Black plays Nh2 (1/3)" highlight + progress update already
   * signals "your move was correct and the puzzle has advanced"; incorrect
   * submits leave the PageTitle and input untouched, so the chip is the
   * *only* signal that anything happened.
   */
  const {
    feedback,
    flashFeedback,
    clearFeedback,
    boardView,
    isOpponentReplying,
    showPlayerMove,
    revealOpponentReply,
  } = usePuzzleBoardFeedback(fen);

  // Owns isSolved + isNavigatingToResult + the post-solve handshake
  // (sessionStorage write, EXP grant Server Action, router.push to /result),
  // or hands the solve to `onSolve` when the caller supplies one.
  const { isSolved, isNavigatingToResult, finishSolve } = usePuzzleCompletion({
    positionId,
    fen,
    onSolve,
  });

  // Scroll the PageTitle into view whenever the opponent auto-plays a
  // new reply. See `usePuzzleScroll` for the full rationale on the
  // rAF + blur + dual-call shape this needs to land reliably on
  // mobile Safari / Chrome with a virtual keyboard open.
  const playerMoveCount = session.playerMoves.length;
  const titleAnchorRef = usePuzzleScroll({
    playerMoveCount,
    lastOpponentMove: session.lastOpponentMove,
  });

  /**
   * `source` records where the move came from so a rejection's feedback shows
   * next to that input — a drag/click on the board flashes over the board (so
   * the eyes stay there), while the panel's text/select/button input flashes
   * at the panel. Defaults to `'input'` since `MoveInputPanel` calls this
   * bare `onSubmit(move)`.
   */
  function handleSubmit(move: AlgebraicNotation, source: PuzzleFeedbackSource = 'input'): boolean {
    const trimmed = move.trim();
    // Ignore input while the opponent's reply is still animating in — the
    // position is mid-transition, so an answer now would race the reveal.
    if (!trimmed || isSolved || isOpponentReplying) return false;

    // All the move-matching logic lives in the pure `evaluatePuzzleSubmit`
    // engine; this handler only applies the resulting state + feedback.
    const outcome = evaluatePuzzleSubmit(session, trimmed, parsedSolutions, solutions);

    if (outcome.kind === 'rejected') {
      setSession(outcome.nextSession);
      flashFeedback('incorrect', source);
      return false;
    }

    setSession(outcome.nextSession);
    setMoveInput('');

    // Positive feedback for the accepted move, next to where it was entered:
    // the celebratory solved chip on the final move, or a plain "correct" ring
    // on an intermediate one. The intermediate ring stays up through the
    // opponent-reply delay below (so a manual-input player gets the same beat
    // of confirmation the board reveal gives), then clears as the reply lands.
    const solved = outcome.solve !== null;
    flashFeedback(solved ? 'solved' : 'correct', source);

    // Paint the player's move right away (highlighted). If the line has an
    // opponent reply, reveal it a beat later — highlighted — so the player can
    // see which piece the opponent moved instead of it landing instantly. The
    // intermediate "correct" ring drops as the reply lands; the solved
    // feedback instead persists until the result-page navigation.
    showPlayerMove(outcome.fenAfterPlayer, outcome.playerMove);

    if (outcome.opponentReply) {
      revealOpponentReply({
        fenAfterReply: outcome.nextSession.currentFen,
        reply: outcome.opponentReply,
        keepFeedback: solved,
      });
    }

    if (outcome.solve) {
      finishSolve({ ...outcome.solve, peekCount, playerMoves: outcome.nextSession.playerMoves });
    }

    return true;
  }

  // Opponent status slot in the PageTitle — mirrors the `aiMoveDisplay`
  // pattern from `games/play/_components/PlayPageClient.tsx`, where the
  // PageTitle is a single-line status surface that switches between the
  // default page heading and transient "AI played X" announcements. Here
  // the PageTitle carries the puzzle's title by default and swaps to
  // "○ White plays Nh2" while the opponent reply is the freshest context.
  // When `isNavigatingToResult` is set (final solve + router.push pending)
  // the PageTitle shows "Loading..." to match the /result-bound transition.
  // When `isSolved` flips to true *without* navigation yet, the "Correct!"
  // confirmation below takes focus, so we revert the title to the puzzle
  // name instead of pinning the last opponent move there.
  const opponentColor: PieceColor = playerColor === 'w' ? 'b' : 'w';
  const opponentStatusKey = opponentColor === 'w' ? 'whitePlayed' : 'blackPlayed';
  const showOpponentStatus = session.lastOpponentMove !== null && !isSolved;
  // Once the user lands a first correct move, `lockedSolutionIndex` pins the
  // active line and we know exactly how many player moves the puzzle has,
  // which lets us label progress as "(2/3)". Before locking — i.e. while the
  // user is still on their first move — there is no canonical total, but the
  // opponent-status branch only fires after a correct move so locking has
  // already happened by the time the badge is rendered. The conditional is
  // defensive in case this contract ever changes.
  const totalPlayerSlots =
    session.lockedSolutionIndex !== null
      ? parsedSolutions[session.lockedSolutionIndex]!.playerSlots.length
      : null;
  let titleContent: ReactNode;
  if (isNavigatingToResult) {
    titleContent = (
      <span data-testid="loading-title" className="text-muted-foreground">
        {tPlay('loading')}
      </span>
    );
  } else if (showOpponentStatus) {
    titleContent = (
      <span data-testid="opponent-status" className="inline-flex items-baseline gap-1.5">
        <CircleMarker color={opponentColor} />
        {/* Re-mounting via `key` is what retriggers the one-shot CSS
         *  animation: each new opponent reply gives a fresh element and so a
         *  fresh animation cycle, even when the SAN happens to repeat from
         *  the previous reply. `motion-safe:` makes the animation a no-op
         *  for users with `prefers-reduced-motion: reduce`. */}
        <span
          key={`opp-${playerMoveCount}`}
          data-testid="opponent-status-text"
          className="motion-safe:animate-title-highlight rounded px-1"
        >
          {t(opponentStatusKey, { move: session.lastOpponentMove! })}
        </span>
        {totalPlayerSlots !== null && (
          <span
            data-testid="opponent-progress"
            className="text-sm font-normal text-muted-foreground"
          >
            ({playerMoveCount}/{totalPlayerSlots})
          </span>
        )}
      </span>
    );
  } else {
    titleContent = positionTitle;
  }

  // Feedback for moves entered through the panel (text / select / button) is
  // surfaced with the panel's own recall-style affordances — a red ring + inline
  // message (and its one-shot shake) on a miss, a green ring on the solving move
  // — which read far clearer than the small corner chip did. A drag/click on the
  // board still flashes its chip over the board (see `boardBadge`).
  const panelError =
    feedback?.source === 'input' && feedback.kind === 'incorrect' ? t('incorrect') : null;
  const panelSuccess =
    feedback?.source === 'input' && (feedback.kind === 'correct' || feedback.kind === 'solved');

  return (
    <div className="space-y-8">
      {/* `scroll-mt-8` repeats the `pt-8` the locale layout puts above the
          title, so scrolling to the title keeps that gap on screen instead
          of pressing the title against the viewport edge. */}
      <div ref={titleAnchorRef} data-testid="title-anchor" className="scroll-mt-8">
        <PageTitle>{titleContent}</PageTitle>
      </div>

      <PagePanel>
        {/* The board and the controls are laid out as in `games/play`: on
            desktop the board takes two columns of three and the move input
            stands beside it, below `lg` they stack. `-mt-4 sm:mt-0` cancels
            PagePanel's mobile top padding so the full-bleed board card also
            reaches the panel's top edge, as on the play surface. */}
        <div className="-mt-4 grid grid-cols-1 gap-4 sm:mt-0 lg:grid-cols-3 lg:gap-8">
          <div className="lg:col-span-2">
            {/* The board stays in its place for the whole session, covered
                until the player asks to see it, as in an AI game: the move
                input below it then never moves whether or not they look.
                The cover shows the puzzle as text — the side to move and both
                sides' pieces — which is all a player solving blind reads, and
                only its button opens the board (a peek; see `revealBoard`).
                The opened board draws every piece whatever the blindfold
                piece preferences say. */}
            <InlineBoardView
              board={{
                fen: boardView.fen,
                playerSide: pieceColorToSide(playerColor),
                flipped,
                lastMove: boardView.lastMove,
                preferences: { ...preferences, showOwnPieces: true, showOpponentPieces: true },
                // Once the board is open, let the player answer directly on
                // it: a click/drag of an own piece submits that move just like
                // the text/select/button input. ChessBoard only emits legal
                // moves, so this runs the same correct/incorrect evaluation as
                // handleSubmit. Disabled while the opponent's reply is revealing
                // so a move can't be dropped onto a mid-transition position.
                // `'board'` routes a rejection's feedback onto the board
                // instead of the input panel.
                onMove:
                  isSolved || isOpponentReplying
                    ? undefined
                    : (san) => handleSubmit(san as AlgebraicNotation, 'board'),
              }}
              moveList={{ movesLength: 0, currentPosition: -1, formattedPgn: [] }}
              navigation={{ onFlipBoard: () => setFlipped((f) => !f) }}
              visibility={{
                kind: 'cover',
                covered: !revealed,
                face: (
                  <div className="flex flex-1 flex-col items-center gap-4 p-4 sm:p-6">
                    <div className="flex w-full flex-1 items-center">
                      <PiecesInfo fen={fen} frameless />
                    </div>
                    <Button
                      variant="outline"
                      icon={<FaEye aria-hidden />}
                      onClick={revealBoard}
                      disabled={isSolved}
                    >
                      {tPlay('showBoard')}
                    </Button>
                  </div>
                ),
              }}
              slots={{
                // Feedback centered over the board — where the player's
                // attention is — rather than at the input panel: red
                // "Incorrect" on a missed board move, the celebratory
                // "Correct! 🎉" on the solving move made on the board.
                boardBadge:
                  feedback?.source === 'board' ? (
                    <FeedbackChip
                      key={`fb-board-${feedback.count}`}
                      kind={feedback.kind}
                      variant="board"
                      label={
                        feedback.kind === 'incorrect'
                          ? t('incorrect')
                          : feedback.kind === 'correct'
                            ? t('correctMove')
                            : t('correct')
                      }
                    />
                  ) : undefined,
                badgeActive: feedback?.source === 'board',
                // Covers the board again, for a player who looked once and
                // wants to go on blind. Free: only opening it is a peek.
                trailingAction: revealed ? (
                  <button
                    type="button"
                    onClick={() => setRevealed(false)}
                    title={tPlay('hideBoard')}
                    aria-label={tPlay('hideBoard')}
                    className={MOVE_NAV_SIDE_BUTTON_CLASS}
                  >
                    <FaEyeSlash className="h-4 w-4" aria-hidden />
                  </button>
                ) : undefined,
              }}
            />
          </div>

          <div className="space-y-4 lg:col-span-1">
            {/*
              Wrap the panel in a `relative` container so the transient
              feedback chip can absolutely-position itself over the panel's
              top-right corner without affecting layout. `flex flex-col gap-3`
              spaces the panel's input area from its input-mode toggle button
              (which `MoveInputPanel` returns as a sibling), mirroring the
              `flex flex-col gap-6` wrapper the play surface uses.
              The input-source feedback chip carries both outcomes: a red
              "Incorrect" on a miss and the celebratory "Correct! 🎉" on the
              solving move (a wrong/right board move flashes over the board
              instead — see `boardBadge`). `error={null}` + `showInlineError=
              {false}` keep the panel from surfacing its own error string, so
              the chip is the sole in-panel feedback channel. `aria-live` on
              the chip wrapper announces the outcome to screen-reader users.
            */}
            <div className="relative flex flex-col gap-3">
              <MoveInputPanel
                preferences={preferences}
                updatePreferences={updatePreferences}
                currentFen={session.currentFen}
                moveInput={moveInput}
                onMoveInputChange={setMoveInput}
                error={panelError}
                // Editing the move clears the feedback (recall behaviour) so the
                // red ring / message doesn't linger over a fresh attempt.
                onErrorClear={clearFeedback}
                onSubmit={handleSubmit}
                disabled={isSolved || isOpponentReplying}
                inputPlaceholder={tPlay('inputMove')}
                selectPlaceholder={tPlay('selectMove')}
                toggleTitle={tPlay('switchInputMode')}
                playerColor={playerColor}
                showLegalMovesHint={false}
                success={panelSuccess}
              />
              <div aria-live="polite" className="pointer-events-none absolute -top-2 right-2 z-10">
                {/* Panel input feedback rides the input's own ring/inline message;
                    only the celebratory solved chip is surfaced here on top. */}
                {feedback?.source === 'input' && feedback.kind === 'solved' && (
                  <FeedbackChip
                    key={`fb-input-${feedback.count}`}
                    kind="solved"
                    variant="input"
                    label={t('correct')}
                  />
                )}
              </div>
            </div>

            {!isSolved && !hideShowAnswer && (
              // A give-up: bail out to the result page (which reveals the
              // solution) at any point, even before a first attempt. `size="lg"`
              // matches the other full-width action buttons in the flow so its
              // height lines up with them.
              <Link
                href={`/practice/puzzle/${positionId}/result`}
                onClick={() => {
                  // Save whatever attempts exist (possibly none) to sessionStorage
                  // so the result page can render. First solution line is a safe
                  // default here because the user has not locked onto any specific
                  // line yet (or has only guessed wrong).
                  writePuzzleResult(positionId, {
                    attempts: session.attempts,
                    solutionLine: (solutions[0] ?? []).map((m) => m.san).join(' '),
                    fen,
                    peekCount,
                  });
                }}
              >
                <Button asChild variant="secondary" size="lg" fullWidth>
                  {t('showAnswer')}
                </Button>
              </Link>
            )}
          </div>
        </div>

        {/* Mirror `PageLayout`'s trailing block — see PageLayout.tsx. */}
        <div className="!mt-4 space-y-4">
          <Divider />
          {breadcrumb}
        </div>
      </PagePanel>
    </div>
  );
}
