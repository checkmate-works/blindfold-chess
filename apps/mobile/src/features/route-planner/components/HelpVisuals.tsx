import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { RoutePlannerProblem } from "@blindfold-chess/features/route-planner";

import { Button } from "../../../components";
import type { HelpVisuals } from "../../help/HelpSheet";
import { MovesStrip } from "./MovesStrip";
import { ProblemHeader } from "./ProblemHeader";
import { RouteBoard } from "./RouteBoard";
import { SquareInput } from "./SquareInput";

/**
 * The problem the help texts name: a knight from e4 to h5, two moves by
 * e4 → f6 → h5 ("Example: e4 → f6 → h5").
 */
const EXAMPLE: RoutePlannerProblem = { piece: "n", start: "e4", end: "h5" };
const START_ONLY = [EXAMPLE.start];

/**
 * The visualization page's demo, one frame at a time: the keypad stages
 * the file, then the rank adds the square to the route, then the
 * submission appends the goal and turns the strip green. Each frame stands
 * for `ms` before the next; the last one loops back to the empty route.
 */
const ENTRY_FRAMES: readonly {
  file: string | null;
  rank: string | null;
  moves: readonly string[];
  verdict: boolean | null;
  ms: number;
}[] = [
  { file: null, rank: null, moves: [], verdict: null, ms: 1400 },
  { file: "f", rank: null, moves: [], verdict: null, ms: 700 },
  { file: null, rank: null, moves: ["f6"], verdict: null, ms: 1200 },
  { file: null, rank: null, moves: ["f6", "h5"], verdict: true, ms: 1800 },
];

const noop = () => {};

/**
 * The step_intro page: the problem as the run states it, over the board
 * the training feedback draws — the knight on its start square and the
 * goal in green — so "start" and "goal" have a place before the player is
 * asked to picture the route without one.
 */
function GoalOnBoard() {
  return (
    <View style={styles.stack}>
      <ProblemHeader problem={EXAMPLE} />
      <RouteBoard
        start={EXAMPLE.start}
        target={EXAMPLE.end}
        piece={EXAMPLE.piece}
        path={START_ONLY}
      />
    </View>
  );
}

/**
 * The step_visualization page: the route strip and the keypad of the run,
 * playing the example's entry on a loop. There is no board here, as there
 * is none in the run: the route is typed square by square and the goal is
 * added on submission.
 */
function RouteEntryDemo() {
  const { t } = useTranslation();
  const [frameIndex, setFrameIndex] = useState(0);
  const frame = ENTRY_FRAMES[frameIndex];

  useEffect(() => {
    const timer = setTimeout(
      () => setFrameIndex((i) => (i + 1) % ENTRY_FRAMES.length),
      frame.ms,
    );
    return () => clearTimeout(timer);
  }, [frame]);

  return (
    <View
      style={styles.stack}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <MovesStrip
        start={EXAMPLE.start}
        end={EXAMPLE.end}
        moves={frame.moves}
        verdict={frame.verdict}
      />
      <SquareInput
        piece={EXAMPLE.piece}
        selectedFile={frame.file}
        selectedRank={frame.rank}
        disabled={false}
        onFilePress={noop}
        onRankPress={noop}
      >
        <Button
          title={t("routePlanner.session.submit")}
          icon="flag"
          onPress={noop}
          size="lg"
          fullWidth
          disabled={frame.moves.length === 0 || frame.verdict !== null}
        />
      </SquareInput>
    </View>
  );
}

/** The route planner's help pictures, by page (`HelpSheet`'s `visuals`). */
export const ROUTE_PLANNER_HELP_VISUALS: HelpVisuals = {
  step_intro: <GoalOnBoard />,
  step_visualization: <RouteEntryDemo />,
};

const styles = StyleSheet.create({
  stack: {
    gap: 16,
  },
});
