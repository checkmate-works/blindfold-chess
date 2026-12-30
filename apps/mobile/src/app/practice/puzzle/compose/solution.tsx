import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Stack, useIsFocused, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";
import type { PositionDraftSolutionMove } from "@blindfold-chess/features/position-draft";

import {
  Button,
  SessionPanes,
  SessionScreen,
  Snackbar,
} from "../../../../components";
import { ChessBoard } from "../../../../features/ai-game/components";
import type { ComposeState } from "../../../../features/position-compose/compose-session";
import { composePositionProblem } from "../../../../features/position-compose/compose-validation";
import { ComposeStatusLine } from "../../../../features/position-compose/ComposeStatusLine";
import {
  appendSolutionMove,
  isSolutionPlayable,
  playableLine,
  solutionEnd,
} from "../../../../features/puzzle-compose/solution-line";
import { SolutionNotesSheet } from "../../../../features/puzzle-compose/SolutionNotesSheet";
import { SolutionStrip } from "../../../../features/puzzle-compose/SolutionStrip";
import {
  composeSessions,
  useComposeConflictAlert,
  useRequireComposeSession,
} from "../../../../features/position-compose/use-compose-session";
import { HeaderIconButton } from "../../../../navigation/HeaderIconButton";
import { boardSideInset, spacing } from "../../../../theme";

/**
 * Puzzle Solution Step (正解手順): the second of the three steps a puzzle is
 * made in. The author plays the solution from the position of the first step,
 * both sides' moves in turn, and may write a note for each move.
 *
 * Moves are entered on the board only, by a drag or a tap, without the
 * keypad and voice dock of the screens where a puzzle is solved: those exist
 * to play without seeing the board, and an author has the whole position in
 * view. The board always shows every piece for the same reason, whatever the
 * blindfold preferences are.
 *
 * The line so far is one row under the board (`SolutionStrip`) and the notes
 * are in a sheet, because the web's note field beside every move would push
 * the board off a phone's screen.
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
 * **For a published puzzle being edited** (`EditProblemScreen`) the screen is
 * no step: its button is Done and goes back there, where everything is saved
 * at once.
 *
 * A draft written elsewhere may hold a line that cannot be played. The board
 * then stands where the line breaks, the row says so, and nothing can be
 * entered until the moves from there on have been taken back.
 */
export default function PuzzleSolutionStep() {
  const router = useRouter();
  const focused = useIsFocused();
  const state = useRequireComposeSession("puzzle");
  useComposeConflictAlert("puzzle");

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
    state !== null &&
    composePositionProblem("puzzle", state.payload.fen) !== null;
  const edited = state?.target?.positionId;
  useEffect(() => {
    if (!unusable || !focused) return;
    router.dismissTo({
      pathname: "/practice/puzzle/compose/position",
      params: edited === undefined ? {} : { edit: edited },
    });
  }, [unusable, focused, router, edited]);

  if (state === null || unusable) {
    return <SessionScreen edges={["left", "right"]}>{null}</SessionScreen>;
  }
  return <SolutionEditor state={state} />;
}

/** The puzzles' session, which holds the line being entered. */
const composeSession = composeSessions.puzzle;

/** The take-back the snackbar offers to undo. */
type TakenBack = {
  move: PositionDraftSolutionMove;
  /** The line the take-back left (`lineKey`). */
  line: string;
  /** Keys the snackbar, so each take-back brings a new one. */
  count: number;
};

function SolutionEditor({ state }: { state: ComposeState }) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { fen, solution } = state.payload;
  const { flipped } = state;
  const editing = state.target !== null;

  const playable = isSolutionPlayable(fen, solution);
  const open = playable && solutionEnd(fen, solution) === "open";
  const tip = playableLine(fen, solution);
  const line = lineKey(fen, solution);

  const [notesOpen, setNotesOpen] = useState(false);
  // While a piece is held on the board, the screen must not scroll under
  // the finger.
  const [pieceHeld, setPieceHeld] = useState(false);
  const [takenBack, setTakenBack] = useState<TakenBack | null>(null);

  const play = (san: string) => {
    const next = appendSolutionMove(fen, solution, san);
    if (next === null) return;
    setTakenBack(null);
    composeSession.update({ solution: next });
  };

  const takeBack = () => {
    const move = solution.at(-1);
    if (move === undefined) return;
    const rest = solution.slice(0, -1);
    composeSession.update({ solution: rest });
    setTakenBack((prev) => ({
      move,
      line: lineKey(fen, rest),
      count: (prev?.count ?? 0) + 1,
    }));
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
          // Without the "2/3" the step has while a puzzle is being written.
          ...(editing && { title: t("puzzleCompose.edit.solution") }),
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
      <View style={styles.body}>
        <SessionPanes
          scroll={{
            style: styles.body,
            showsVerticalScrollIndicator: false,
            scrollEnabled: !pieceHeld,
          }}
          style={{
            paddingBottom: Math.max(insets.bottom, CONTENT_PADDING_BOTTOM),
          }}
          boardStyle={styles.board}
          lead={
            <View style={styles.lead}>
              <ComposeStatusLine state={state} />
            </View>
          }
          board={
            <ChessBoard
              fen={tip.fen}
              flipped={flipped}
              lastMove={tip.lastMove}
              onMove={open ? play : undefined}
              movableColor={isBlackToMoveFromFen(tip.fen) ? "black" : "white"}
              onDragActiveChange={setPieceHeld}
            />
          }
          footer={
            takenBack?.line === line && (
              <Snackbar
                key={takenBack.count}
                message={t("puzzleCompose.solution.takenBack", {
                  move: takenBack.move.san,
                })}
                actionLabel={t("gameHistory.undo")}
                onAction={() =>
                  composeSession.update({
                    solution: [...solution, takenBack.move],
                  })
                }
                // Only its own: one still fading out as the next one comes
                // in must not take the new snackbar with it.
                onDismiss={() => {
                  const { count } = takenBack;
                  setTakenBack((prev) => (prev?.count === count ? null : prev));
                }}
              />
            )
          }
        >
          <View style={styles.controls}>
            <SolutionStrip
              fen={fen}
              solution={solution}
              onTakeBack={takeBack}
              onOpenNotes={() => setNotesOpen(true)}
            />
            <Button
              title={
                editing ? t("positionCompose.edit.done") : t("common.next")
              }
              onPress={() =>
                editing
                  ? router.back()
                  : router.push("/practice/puzzle/compose/details")
              }
              disabled={solution.length === 0}
              size="sm"
              fullWidth
              testID="solution-next"
            />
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

/** Tells one line of moves from another; notes do not count. */
function lineKey(
  fen: string,
  solution: readonly PositionDraftSolutionMove[],
): string {
  return [fen, ...solution.map(({ san }) => san)].join("|");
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
  controls: {
    paddingHorizontal: spacing.lg,
    marginTop: CONTENT_GAP,
    gap: CONTENT_GAP,
  },
});
