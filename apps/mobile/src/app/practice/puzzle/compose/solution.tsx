import { useEffect, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Stack, useIsFocused, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  executeMove,
  isBlackToMoveFromFen,
} from "@blindfold-chess/features/chess-core";
import type { PositionDraftSolutionMove } from "@blindfold-chess/features/position-draft";

import {
  Button,
  SessionPanes,
  SessionScreen,
  Snackbar,
} from "../../../../components";
import { ChessBoard } from "../../../../features/ai-game/components";
import {
  MoveInputDock,
  useMoveInput,
  type MoveInputSource,
} from "../../../../features/move-input";
import { settleBodyHeight } from "../../../../features/puzzle-compose/body-height";
import type { ComposeState } from "../../../../features/puzzle-compose/compose-session";
import {
  composeErrorKey,
  composePositionProblem,
} from "../../../../features/puzzle-compose/compose-validation";
import { DraftStatusLine } from "../../../../features/puzzle-compose/DraftStatusLine";
import {
  appendSolutionMove,
  isSolutionPlayable,
  solutionEnd,
} from "../../../../features/puzzle-compose/solution-line";
import { SolutionNotesSheet } from "../../../../features/puzzle-compose/SolutionNotesSheet";
import { SolutionStrip } from "../../../../features/puzzle-compose/SolutionStrip";
import {
  composeSession,
  useComposeConflictAlert,
  useRequireComposeSession,
} from "../../../../features/puzzle-compose/use-compose-session";
import { useBoardSizeLimit, useContentSize } from "../../../../layout";
import { moveRejectedHaptics } from "../../../../lib/haptics";
import { HeaderIconButton } from "../../../../navigation/HeaderIconButton";
import { boardSideInset, spacing, touchTarget } from "../../../../theme";

/**
 * Puzzle Solution Step (正解手順): the second of the three steps a puzzle is
 * made in. The author plays the solution from the position of the first step,
 * both sides' moves in turn, and may write a note for each move.
 *
 * Moves are entered as they are when a puzzle is solved: on the same board
 * (a tap or a drag) and with the same dock (keypad and voice, through
 * `useMoveInput`), so that the app has one way to enter a move and a change
 * to it reaches this screen too. The board always shows every piece: the
 * blindfold preferences are for playing, and an author has nothing to gain
 * from a hidden position.
 *
 * The line so far is one row under the board (`SolutionStrip`) and the notes
 * are in a sheet, because the web's note field beside every move does not
 * fit a phone's height with a board and a keypad on it.
 *
 * "Take back one move" acts at once, without asking, since the snackbar's
 * Undo brings the move and its note back. That offer stands only while the
 * line is the one the take-back left: after another move the old one no
 * longer belongs at its end.
 *
 * The board stays at the end of the line; there is no stepping back through
 * it as on the web. A line has 20 moves at most, so there is little to look
 * back over, and a board standing at an earlier move would need its input
 * locked, one more state to show and explain.
 *
 * A draft written elsewhere may hold a line that cannot be played. The board
 * then stands where the line breaks, the row says so, and nothing can be
 * entered until the moves from there on have been taken back.
 */
export default function PuzzleSolutionStep() {
  const router = useRouter();
  const focused = useIsFocused();
  const state = useRequireComposeSession();
  useComposeConflictAlert();

  // Checked for as long as the screen is in front, not only on arrival: the
  // server's version taken after a conflict brings its own position. Behind
  // another screen it waits, as going back would take that screen away.
  //
  // `dismissTo` closes this screen onto the position step under it, or takes
  // this one's place when there is none. `replace` would put a second
  // position step on top of the first, and since a position step ends the
  // session when it is removed, Back from the second would uncover a first
  // with no puzzle to draw: an empty screen. `dismissTo` finds the step by
  // its route name, so one opened with a `draft` is found too; it loses that
  // parameter, which it reads only when it opens, and shows the session's
  // position.
  const unusable =
    state !== null && composePositionProblem(state.payload.fen) !== null;
  useEffect(() => {
    if (unusable && focused)
      router.dismissTo("/practice/puzzle/compose/position");
  }, [unusable, focused, router]);

  if (state === null || unusable) {
    return <SessionScreen edges={["left", "right"]}>{null}</SessionScreen>;
  }
  return <SolutionEditor state={state} />;
}

/** What the snackbar is about; `count` keys it, so each one is a new one. */
type Notice = { count: number } & (
  | {
      kind: "takenBack";
      move: PositionDraftSolutionMove;
      /** The line the take-back left (`lineKey`). */
      line: string;
    }
  | { kind: "illegal"; san: string; line: string }
);

function SolutionEditor({ state }: { state: ComposeState }) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { fen, solution } = state.payload;
  const { flipped } = state;

  const playable = isSolutionPlayable(fen, solution);
  const open = playable && solutionEnd(fen, solution) === "open";
  const tip = playedLine(fen, solution);
  const line = lineKey(fen, solution);

  const [notesOpen, setNotesOpen] = useState(false);
  // While a piece is held on the board, the screen must not scroll under
  // the finger.
  const [pieceHeld, setPieceHeld] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const paddingBottom = Math.max(insets.bottom, CONTENT_PADDING_BOTTOM);
  const { boardLimit, onBodyLayout, onLeadLayout, onControlsLayout } =
    useStackedBoardLimit(paddingBottom);

  /** Adds a move from the dock or the board; false when it is illegal here. */
  const play = (san: string, source: MoveInputSource | "board"): boolean => {
    const next = open ? appendSolutionMove(fen, solution, san) : null;
    if (next === null) {
      if (source === "typed") {
        moveRejectedHaptics();
        setNotice((prev) => ({
          kind: "illegal",
          san,
          line,
          count: (prev?.count ?? 0) + 1,
        }));
      }
      return false;
    }
    setNotice(null);
    composeSession.update({ solution: next });
    return true;
  };

  const input = useMoveInput({
    fen: tip.fen,
    enabled: open,
    // The question about a conflict is a dialog of this screen as well: what
    // is said while it is up is not a move.
    suspended: notesOpen || state.conflict !== null,
    onSubmit: play,
    // A typed key takes away only the word about the refused move, whose
    // "Edit" would wipe that key. The way back from a take-back stays.
    onEdit: () => setNotice((prev) => (prev?.kind === "illegal" ? null : prev)),
    ply: solution.length,
    ownMove: solution.at(-1)?.san ?? null,
    // Nobody answers here: the author enters both sides' moves.
    opponentMoveSignal: 0,
    opponentMove: null,
  });

  const takeBack = () => {
    const move = solution.at(-1);
    if (move === undefined) return;
    const rest = solution.slice(0, -1);
    // A move typed for the position just left would not fit this one.
    input.clear();
    composeSession.update({ solution: rest });
    setNotice((prev) => ({
      kind: "takenBack",
      move,
      line: lineKey(fen, rest),
      count: (prev?.count ?? 0) + 1,
    }));
  };

  const restore = (move: PositionDraftSolutionMove) => {
    input.clear();
    composeSession.update({ solution: [...solution, move] });
  };

  const changeNote = (index: number, note: string) =>
    composeSession.update({
      solution: solution.map((move, i) =>
        i === index ? { ...move, note } : move,
      ),
    });

  return (
    // The column pads the home indicator itself, as the solving screen's.
    <SessionScreen edges={["left", "right"]}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderIconButton
              icon="swap-vertical"
              accessibilityLabel={t("puzzle.session.flipBoard")}
              onPress={() => composeSession.setFlipped(!flipped)}
              testID="solution-flip-board"
            />
          ),
        }}
      />
      <View style={styles.body} onLayout={onBodyLayout}>
        <SessionPanes
          scroll={{
            style: styles.body,
            showsVerticalScrollIndicator: false,
            keyboardShouldPersistTaps: "handled",
            scrollEnabled: !pieceHeld,
            // Lifts the dock's field above the system keyboard on iOS
            // (Android resizes the window).
            automaticallyAdjustKeyboardInsets: true,
          }}
          style={{ paddingBottom }}
          boardStyle={styles.board}
          lead={
            <View style={styles.lead} onLayout={onLeadLayout}>
              <DraftStatusLine
                status={state.sync}
                errorMessage={
                  state.errorCode ? t(composeErrorKey(state.errorCode)) : null
                }
                onRetry={() => void composeSession.flush()}
              />
            </View>
          }
          board={
            <SolutionBoard
              fen={tip.fen}
              lastMove={tip.lastMove}
              flipped={flipped}
              stackedLimit={boardLimit}
              onMove={open ? (san) => void play(san, "board") : undefined}
              onDragActiveChange={setPieceHeld}
            />
          }
          footer={
            notice?.line === line && (
              <Snackbar
                key={notice.count}
                message={
                  notice.kind === "takenBack"
                    ? t("puzzleCompose.solution.takenBack", {
                        move: notice.move.san,
                      })
                    : t("aiGame.session.invalidMoveWithInput", {
                        move: notice.san,
                      })
                }
                actionLabel={
                  notice.kind === "takenBack"
                    ? t("gameHistory.undo")
                    : t("buttonInput.action.restore")
                }
                onAction={
                  notice.kind === "takenBack"
                    ? () => restore(notice.move)
                    : input.clear
                }
                // Only its own: one still fading out as the next one comes
                // in must not take the new snackbar with it.
                onDismiss={() => {
                  const { count } = notice;
                  setNotice((prev) => (prev?.count === count ? null : prev));
                }}
              />
            )
          }
        >
          <View style={styles.controls} onLayout={onControlsLayout}>
            <SolutionStrip
              fen={fen}
              solution={solution}
              onTakeBack={takeBack}
              onOpenNotes={() => setNotesOpen(true)}
            />
            <Button
              title={t("common.next")}
              onPress={() => router.push("/practice/puzzle/compose/details")}
              disabled={solution.length === 0}
              size="sm"
              fullWidth
              testID="solution-next"
            />
            <MoveInputDock {...input.dock} />
          </View>
        </SessionPanes>
      </View>
      <SolutionNotesSheet
        visible={notesOpen}
        fen={fen}
        solution={solution}
        onChangeNote={changeNote}
        onClose={() => setNotesOpen(false)}
      />
    </SessionScreen>
  );
}

/**
 * The board at the end of the line. A component of its own because the limit
 * is read inside `SessionPanes`' board pane: beside the controls the pane's
 * own limit applies, and `stackedLimit` only where the board is above them.
 */
function SolutionBoard({
  fen,
  lastMove,
  flipped,
  stackedLimit,
  onMove,
  onDragActiveChange,
}: {
  fen: string;
  lastMove: { from: string; to: string } | null;
  flipped: boolean;
  stackedLimit: number;
  onMove?: (san: string) => void;
  onDragActiveChange: (active: boolean) => void;
}) {
  const maxSize = useBoardSizeLimit(stackedLimit);
  return (
    <View style={styles.boardCenter}>
      <ChessBoard
        fen={fen}
        flipped={flipped}
        lastMove={lastMove}
        maxSize={maxSize}
        onMove={onMove}
        movableColor={isBlackToMoveFromFen(fen) ? "black" : "white"}
        onDragActiveChange={onDragActiveChange}
      />
    </View>
  );
}

/** The position after the moves that can be played, and the last of them. */
function playedLine(
  fen: string,
  solution: readonly PositionDraftSolutionMove[],
): { fen: string; lastMove: { from: string; to: string } | null } {
  let tip = fen;
  let lastMove: { from: string; to: string } | null = null;
  for (const { san } of solution) {
    const played = executeMove(tip, san);
    if (played === null) break;
    tip = played.fen;
    lastMove = { from: played.moveResult.from, to: played.moveResult.to };
  }
  return { fen: tip, lastMove };
}

/** Tells one line of moves from another; notes do not count. */
function lineKey(
  fen: string,
  solution: readonly PositionDraftSolutionMove[],
): string {
  return [fen, ...solution.map(({ san }) => san)].join("|");
}

/**
 * The smallest board worth shrinking to (30pt a square). Under it the moves
 * are too hard to tap, and a full-size board in a scrolling column is the
 * better of the two.
 */
const MIN_FITTED_BOARD = 240;

/**
 * Guesses for the first frame, before anything is laid out. The header's is
 * the lowest one there is, since a reported height that leaves less than it
 * is told apart by it (`settleBodyHeight`).
 */
const HEADER_HEIGHT_GUESS = 44;
const DOCK_HEIGHT_GUESS = 308;

/**
 * How large the board may be for the status line, the board, the row of
 * moves, "Next" and the dock to fit the screen together, when they are
 * stacked. This screen has a header and three rows more than the solving
 * screen, whose full-width board leaves the dock no room to spare, and a
 * dock that has to be scrolled to between moves is worse than smaller
 * squares: the keypad has full-size keys for the same moves.
 *
 * Measured rather than added up from constants, since the rows grow with the
 * system text size. The room kept is the largest seen in a window: Android
 * takes the system keyboard's height out of it, and the board must not
 * change size when the move field is tapped.
 */
function useStackedBoardLimit(paddingBottom: number) {
  const insets = useSafeAreaInsets();
  const window = useContentSize();
  const [body, setBody] = useState<{ window: string; height: number | null }>({
    window: "",
    height: null,
  });
  const [lead, setLead] = useState<number>(touchTarget.actionSize);
  const [controls, setControls] = useState(
    touchTarget.actionSize * 2 + CONTENT_GAP * 2 + DOCK_HEIGHT_GUESS,
  );
  const windowKey = `${window.width}x${window.height}`;
  const bodyCeiling = window.height - insets.top - HEADER_HEIGHT_GUESS;
  const bodyHeight =
    (body.window === windowKey ? body.height : null) ?? bodyCeiling;
  const room = Math.floor(
    bodyHeight - lead - controls - CONTENT_GAP - paddingBottom,
  );
  return {
    boardLimit: room >= MIN_FITTED_BOARD ? room : Infinity,
    onBodyLayout: (event: LayoutChangeEvent) => {
      const { height } = event.nativeEvent.layout;
      setBody((prev) => ({
        window: windowKey,
        height: settleBodyHeight(
          prev.window === windowKey ? prev.height : null,
          height,
          bodyCeiling,
        ),
      }));
    },
    onLeadLayout: (event: LayoutChangeEvent) =>
      setLead(event.nativeEvent.layout.height),
    onControlsLayout: (event: LayoutChangeEvent) =>
      setControls(event.nativeEvent.layout.height),
  };
}

const CONTENT_PADDING_BOTTOM = spacing.md;
const CONTENT_GAP = spacing.sm;

const styles = StyleSheet.create({
  body: {
    flex: 1,
  },
  lead: {
    paddingHorizontal: spacing.lg,
  },
  // The narrow margin of every board that is played on.
  board: {
    marginHorizontal: boardSideInset,
  },
  boardCenter: {
    alignItems: "center",
  },
  controls: {
    paddingHorizontal: spacing.lg,
    marginTop: CONTENT_GAP,
    gap: CONTENT_GAP,
  },
});
