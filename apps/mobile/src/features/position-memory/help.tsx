import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "../../components";
import { useTheme, withAlpha } from "../../theme";
import { FenBoard } from "../fen/components/FenBoard";
import { SQUARE_TINTS } from "../fen/components/RecreationResult";
import type { SheetPage } from "../help/PagedSheet";
import { useFrameLoop } from "../help/use-frame-loop";
import { PiecesInfo } from "../puzzle/components/PiecesInfo";

/**
 * The example the pictures memorise: five pieces, few enough to place one
 * by one on a loop the reader can follow, and spread over both sides.
 */
const EXAMPLE_FEN = "6k1/8/8/3q4/8/2N5/8/3R2K1 w - - 0 1";
const EMPTY_FEN = "8/8/8/8/8/8/8/8 w - - 0 1";

/**
 * The example rebuilt one piece at a time, the square just filled with
 * each, ending on `EXAMPLE_FEN`.
 */
const REBUILD: readonly { fen: string; square: string }[] = [
  { fen: "8/8/8/8/8/8/8/6K1 w - - 0 1", square: "g1" },
  { fen: "8/8/8/8/8/8/8/3R2K1 w - - 0 1", square: "d1" },
  { fen: "8/8/8/8/8/2N5/8/3R2K1 w - - 0 1", square: "c3" },
  { fen: "6k1/8/8/8/8/2N5/8/3R2K1 w - - 0 1", square: "g8" },
  { fen: EXAMPLE_FEN, square: "d5" },
];

/**
 * A recreation of the example with one of each mistake the result marks:
 * a rook where the queen was (d5, wrong), the knight left out (c3,
 * missing) and put one square off instead (b3, extra). The rest is right.
 */
const ATTEMPT_FEN = "6k1/8/8/3r4/8/1N6/8/3R2K1 w - - 0 1";
const ATTEMPT_TINTS: Readonly<Record<string, string>> = {
  g1: SQUARE_TINTS.correct,
  d1: SQUARE_TINTS.correct,
  g8: SQUARE_TINTS.correct,
  d5: SQUARE_TINTS.incorrect,
  c3: SQUARE_TINTS.missing,
  b3: SQUARE_TINTS.extra,
};

/** The board in the sheet: about half the height the sheet can give. */
const BOARD_MAX_SIZE = 220;

const MEMORIZE_MS = 2600;
const BLANK_MS = 1000;
const PLACE_MS = 900;
const HOLD_MS = 2200;

/** A picture the page's text says in words: no taps, no screen reader stop. */
function Picture({ children }: { children: ReactNode }) {
  return (
    <View
      style={styles.picture}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {children}
    </View>
  );
}

/** The run in three beats: the position shown, the board emptied, the position rebuilt. */
function MemorizeThenRecreate() {
  const frame = useFrameLoop([MEMORIZE_MS, BLANK_MS, HOLD_MS]);
  return (
    <Picture>
      <FenBoard
        fen={frame === 1 ? EMPTY_FEN : EXAMPLE_FEN}
        maxSize={BOARD_MAX_SIZE}
        showCoordinates
      />
    </Picture>
  );
}

/** The "piece list" way of memorising: the same position as text. */
function PieceList() {
  return (
    <Picture>
      <View style={styles.wide}>
        <PiecesInfo fen={EXAMPLE_FEN} showSideToMove={false} />
      </View>
    </Picture>
  );
}

/** The empty board filled piece by piece, the square just filled marked. */
function PlacePieces() {
  const { chessColors } = useTheme();
  const frame = useFrameLoop([
    BLANK_MS,
    ...REBUILD.map((_, i) => (i === REBUILD.length - 1 ? HOLD_MS : PLACE_MS)),
  ]);
  const step = frame === 0 ? null : REBUILD[frame - 1];
  const tint = withAlpha(chessColors.boardFocus, 0.3);
  return (
    <Picture>
      <FenBoard
        fen={step?.fen ?? EMPTY_FEN}
        maxSize={BOARD_MAX_SIZE}
        showCoordinates
        squareTint={(square) => (square === step?.square ? tint : undefined)}
      />
    </Picture>
  );
}

/** A recreation marked as the result marks it. */
function MarkedAttempt() {
  return (
    <Picture>
      <FenBoard
        fen={ATTEMPT_FEN}
        maxSize={BOARD_MAX_SIZE}
        showCoordinates
        squareTint={(square) => ATTEMPT_TINTS[square]}
      />
    </Picture>
  );
}

/**
 * The web tutorial's position with a button that starts a run on it. The
 * board is a picture; the button is the one control in the sheet's pages.
 */
function TryTutorial({
  fen,
  label,
  onTry,
}: {
  fen: string;
  label: string;
  onTry: () => void;
}) {
  return (
    <View style={styles.stack}>
      <Picture>
        <FenBoard fen={fen} maxSize={BOARD_MAX_SIZE} showCoordinates />
      </Picture>
      <Button
        title={label}
        icon="play-outline"
        // Outlined: the sheet's own Close below it is the primary action.
        variant="outline"
        onPress={onTry}
        testID="position-memory-help-try"
      />
    </View>
  );
}

/**
 * Position memory's help, behind the "?" of the featured problems' list and
 * of a problem's page: what the practice is (the web's overview), how to
 * choose the way to memorise, how pieces go back on the board, how the
 * result marks them, and the web tutorial's position to try.
 *
 * @description
 * The overview and tutorial texts are the web's (`moduleHelp.positionMemory`,
 * generated); the pages between them are the app's own
 * (`positionMemoryHelp.*`), since the web says them on its setup form and
 * in its spotlight tour, neither of which the app has. The tutorial page's
 * button starts a run on the web tutorial's position (the Lucena, on its
 * 60 s clock): `onTryTutorial` closes the sheet and opens the session.
 *
 * moduleHelp.positionMemory.overview, moduleHelp.positionMemory.tutorial,
 * positionMemoryHelp.settings, positionMemoryHelp.place,
 * positionMemoryHelp.result (each with .title and .body),
 * positionMemoryHelp.tryTutorial
 */
export function positionMemoryHelpPages(
  t: (key: string) => string,
  tutorial: { fen: string; onTry: () => void },
): SheetPage[] {
  const own = (page: string, visual: ReactNode): SheetPage => ({
    key: `positionMemory.${page}`,
    title: t(`positionMemoryHelp.${page}.title`),
    body: t(`positionMemoryHelp.${page}.body`),
    visual,
  });
  const web = (page: string, visual: ReactNode): SheetPage => ({
    key: `positionMemory.${page}`,
    title: t(`moduleHelp.positionMemory.${page}.title`),
    body: t(`moduleHelp.positionMemory.${page}.body`),
    visual,
  });
  return [
    web("overview", <MemorizeThenRecreate />),
    own("settings", <PieceList />),
    own("place", <PlacePieces />),
    own("result", <MarkedAttempt />),
    web(
      "tutorial",
      <TryTutorial
        fen={tutorial.fen}
        label={t("positionMemoryHelp.tryTutorial")}
        onTry={tutorial.onTry}
      />,
    ),
  ];
}

const styles = StyleSheet.create({
  picture: {
    alignItems: "center",
  },
  wide: {
    alignSelf: "stretch",
  },
  stack: {
    gap: 12,
  },
});
