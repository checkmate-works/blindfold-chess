import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { ButtonInput } from "../ai-game/components";
import type { SheetPage } from "../help/PagedSheet";
import { useFrameLoop } from "../help/use-frame-loop";
import { LineProgress, ReplyStatus } from "./components/ReplyStatus";
import { PuzzleBoard } from "./components/PuzzleBoard";

/**
 * The example the pictures solve, a back-rank mate in two: 1.Re8+ Rxe8
 * 2.Rxe8#. Two moves, so it has an opponent's reply to show, and few
 * enough pieces that the covered board's list stays short in the sheet.
 */
const EXAMPLE_FEN = "3r2k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1";

/** The first move, typed one key at a time on the input page. */
const TYPED = ["R", "Re", "Re8", "Re8+"] as const;

/** The board in the sheet: about half the height the sheet can give. */
const BOARD_MAX_SIZE = 220;

const KEY_MS = 700;
const HOLD_MS = 1800;
const COVER_MS = 2200;
const OPEN_MS = 2600;

const noop = () => {};

/** A picture the page's text says in words: no taps, no screen reader stop. */
function Picture({
  children,
  centred = true,
}: {
  children: ReactNode;
  /** Centre a board; a keypad spans the sheet instead. */
  centred?: boolean;
}) {
  return (
    <View
      style={centred ? styles.centred : undefined}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {children}
    </View>
  );
}

/** The session's covered board: the side to move and the pieces as text. */
function CoveredBoard() {
  return (
    <Picture>
      <PuzzleBoard
        fen={EXAMPLE_FEN}
        piecesFen={EXAMPLE_FEN}
        flipped={false}
        movableColor="white"
        revealed={false}
        onReveal={noop}
        maxSize={BOARD_MAX_SIZE}
      />
    </Picture>
  );
}

/** The keypad typing the first move key by key, then lighting submit. */
function TypingKeypad() {
  const frame = useFrameLoop(
    TYPED.map((_, i) => (i === TYPED.length - 1 ? HOLD_MS : KEY_MS)),
  );
  return (
    <Picture centred={false}>
      <ButtonInput
        fen={EXAMPLE_FEN}
        onSubmit={noop}
        demo={{ input: TYPED[frame], submittable: frame === TYPED.length - 1 }}
      />
    </Picture>
  );
}

/**
 * The top row's status after the first right move: the reply and one of
 * two moves done. In a row, as the session's top row lays it out.
 */
function ReplyInTopRow() {
  return (
    <Picture>
      <View style={styles.status}>
        <ReplyStatus
          opponentColor="b"
          move="Rxe8"
          replyCount={1}
          progress={<LineProgress done={1} total={2} />}
        />
      </View>
    </Picture>
  );
}

/** The covered board, then the same position opened, on a loop. */
function PeekLoop() {
  const open = useFrameLoop([COVER_MS, OPEN_MS]) === 1;
  return (
    <Picture>
      <PuzzleBoard
        fen={EXAMPLE_FEN}
        piecesFen={EXAMPLE_FEN}
        flipped={false}
        movableColor="white"
        revealed={open}
        onReveal={noop}
        onHide={noop}
        maxSize={BOARD_MAX_SIZE}
      />
    </Picture>
  );
}

/** The help pages, in order, with the picture each page draws. */
const PAGES: readonly { page: string; visual?: () => ReactNode }[] = [
  { page: "blind", visual: () => <CoveredBoard /> },
  { page: "input", visual: () => <TypingKeypad /> },
  { page: "reply", visual: () => <ReplyInTopRow /> },
  { page: "peek", visual: () => <PeekLoop /> },
  { page: "answer" },
];

/**
 * The puzzles' help, behind the "?" of the puzzle list and a puzzle's
 * page, read before solving (the session itself has no "?"): solving
 * blind from the piece list, entering a move on the keypad, the opponent's
 * reply, what a look at the board costs, and the ways out of solving (the
 * session header's bulb "Hint" and flag "Show answer", and "Memorize
 * only").
 *
 * @description
 * The web has no help for puzzles to copy, so the text is the app's own
 * (`puzzleHelp.*`). A puzzle's session is the one screen in the app that
 * hands the player a board they may not see, a keypad and a cost for
 * looking, so each page draws the session's own part: the covered board,
 * the keypad typing a move, the reply row, the board opening.
 *
 * puzzleHelp.blind, puzzleHelp.input, puzzleHelp.reply, puzzleHelp.peek,
 * puzzleHelp.answer (each with .title and .body)
 */
export function puzzleHelpPages(t: (key: string) => string): SheetPage[] {
  return PAGES.map(({ page, visual }) => ({
    key: `puzzle.${page}`,
    title: t(`puzzleHelp.${page}.title`),
    body: t(`puzzleHelp.${page}.body`),
    visual: visual?.(),
  }));
}

const styles = StyleSheet.create({
  centred: {
    alignItems: "center",
  },
  // About the room the session's top row leaves the status.
  status: {
    flexDirection: "row",
    width: 180,
  },
});
