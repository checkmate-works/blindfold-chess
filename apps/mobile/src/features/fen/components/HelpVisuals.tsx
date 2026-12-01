import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { useTheme, withAlpha } from "../../../theme";
import type { HelpVisuals } from "../../help/HelpSheet";
import { FenBoard } from "./FenBoard";
import { FenDisplay } from "./SessionParts";

/**
 * The overview's example: the Italian-style opening after 1.e4 e5 2.Nf3
 * Nc6, chosen because its ranks show every kind of FEN part — a full rank
 * of pieces, pawns with gaps, a lone piece with digits on both sides and an
 * empty rank written as `8`.
 */
const OVERVIEW_FEN =
  "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3";

/** The web tutorial's position: the two kings and one white pawn. */
const TUTORIAL_FEN = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1";

/**
 * The tutorial's rebuild, one frame per piece placed: the board the player
 * fills, the square just filled and that piece's rank in the FEN. Kept in
 * the order a player reading the FEN bottom-up would place them, the last
 * frame being `TUTORIAL_FEN` itself.
 */
const TUTORIAL_FRAMES: readonly {
  board: string;
  square: string | null;
  row: number | undefined;
}[] = [
  { board: "8/8/8/8/8/8/8/8 w - - 0 1", square: null, row: undefined },
  { board: "8/8/8/8/8/8/8/4K3 w - - 0 1", square: "e1", row: 7 },
  { board: "8/8/8/8/8/8/4P3/4K3 w - - 0 1", square: "e2", row: 6 },
  { board: TUTORIAL_FEN, square: "e8", row: 0 },
];

const STEP_MS = 1300;
const HOLD_MS = 2200;

/** Steps through `count` frames, one every `STEP_MS`, the last held `HOLD_MS`. */
function useFrameLoop(count: number): number {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const last = frame === count - 1;
    const timer = setTimeout(
      () => setFrame(last ? 0 : frame + 1),
      last ? HOLD_MS : STEP_MS,
    );
    return () => clearTimeout(timer);
  }, [frame, count]);
  return frame;
}

/** A picture the page's text says in words: no taps, no screen reader stop. */
function Picture({ children }: { children: ReactNode }) {
  return (
    <View
      style={styles.stack}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {children}
    </View>
  );
}

/**
 * The overview page: the FEN read out one rank at a time, each part marked
 * in the string and its rank tinted on the board, from the eighth rank down
 * as FEN writes them; then the whole position at once before it starts over.
 */
function RankByRank() {
  const { colors } = useTheme();
  // Eight ranks, then one frame with nothing marked.
  const frame = useFrameLoop(9);
  const row = frame < 8 ? frame : undefined;
  const rank = row === undefined ? null : String(8 - row);
  const tint = withAlpha(colors.primary, 0.3);

  return (
    <Picture>
      <FenDisplay fen={OVERVIEW_FEN} highlightRow={row} />
      <FenBoard
        fen={OVERVIEW_FEN}
        showCoordinates
        squareTint={(square) => (square[1] === rank ? tint : undefined)}
      />
    </Picture>
  );
}

/**
 * The tutorial page: the session's FEN box over its board, filled piece by
 * piece as a player rebuilding the FEN would, each piece's part of the FEN
 * marked as it lands.
 */
function Rebuild() {
  const { colors } = useTheme();
  const frame = TUTORIAL_FRAMES[useFrameLoop(TUTORIAL_FRAMES.length)];
  const tint = withAlpha(colors.primary, 0.3);

  return (
    <Picture>
      <FenDisplay fen={TUTORIAL_FEN} highlightRow={frame.row} />
      <FenBoard
        fen={frame.board}
        showCoordinates
        squareTint={(square) => (square === frame.square ? tint : undefined)}
      />
    </Picture>
  );
}

/** The FEN drill's help pictures, by page (`HelpSheet`'s `visuals`). */
export const FEN_HELP_VISUALS: HelpVisuals = {
  overview: <RankByRank />,
  tutorial: <Rebuild />,
};

const styles = StyleSheet.create({
  stack: {
    gap: 12,
  },
});
