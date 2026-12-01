import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { knightTourStateFromPath } from "@blindfold-chess/features/knight-tour";

import type { HelpVisuals } from "../../help/HelpSheet";
import { HELP_TOUR } from "../help-tour";
import { KnightTourBoard } from "./KnightTourBoard";

/**
 * How many squares the overview's replay covers before it starts over:
 * enough for the crosses to show that a visited square stays taken, short
 * enough to loop before the reader has finished the text.
 */
const OPENING_LENGTH = 12;

const NO_SQUARES: readonly string[] = [];

type TourReplayProps = {
  /** The squares to replay, the first one the knight's starting square. */
  path: readonly string[];
  /** Milliseconds between two moves. */
  moveMs: number;
  /** Milliseconds the finished replay stands before it starts over. */
  holdMs: number;
  /** Number the visited squares (the result's board) instead of crossing them out. */
  showMoveNumbers: boolean;
};

/**
 * `path` played on the run's board one move at a time, on a loop. The board
 * is the one the tour itself draws, so the knight, the crosses and the move
 * numbers look here as they will under the player's finger. It takes no
 * taps and is hidden from screen readers: the page's text says the same.
 */
function TourReplay({
  path,
  moveMs,
  holdMs,
  showMoveNumbers,
}: TourReplayProps) {
  const [length, setLength] = useState(1);
  const state = useMemo(
    () => knightTourStateFromPath(path.slice(0, length)),
    [path, length],
  );

  useEffect(() => {
    const finished = length >= path.length;
    const timer = setTimeout(
      () => setLength(finished ? 1 : length + 1),
      finished ? holdMs : moveMs,
    );
    return () => clearTimeout(timer);
  }, [length, path.length, moveMs, holdMs]);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <KnightTourBoard
        currentSquare={state.currentSquare}
        visitedSquares={state.visitedSquares}
        tappableSquares={NO_SQUARES}
        showMoveNumbers={showMoveNumbers}
      />
    </View>
  );
}

/**
 * The knight's tour help pictures, by page (`HelpSheet`'s `visuals`):
 *
 * - overview ("visit every square once"): the opening of a tour as the run
 *   draws it, the knight moving on and every square it leaves crossed out.
 * - tutorial: the web tutorial's replay, the whole tour with each square
 *   numbered by the move that reached it, ending on a board with all 64
 *   filled.
 */
export const KNIGHT_TOUR_HELP_VISUALS: HelpVisuals = {
  overview: (
    <TourReplay
      path={HELP_TOUR.slice(0, OPENING_LENGTH)}
      moveMs={700}
      holdMs={1800}
      showMoveNumbers={false}
    />
  ),
  tutorial: (
    <TourReplay path={HELP_TOUR} moveMs={180} holdMs={3000} showMoveNumbers />
  ),
};
