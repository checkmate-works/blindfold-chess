import { describe, expect, it } from "vitest";
import {
  isTourComplete,
  knightTourStateFromPath,
} from "@blindfold-chess/features/knight-tour";

import { HELP_TOUR } from "../help-tour";

describe("HELP_TOUR", () => {
  it("is a complete tour the run would accept move by move", () => {
    // knightTourStateFromPath drops any square that is not a knight move
    // onto an unvisited square, so a slip in the list shortens the tour.
    const state = knightTourStateFromPath(HELP_TOUR);
    expect(state.moveHistory).toEqual(HELP_TOUR);
    expect(isTourComplete(state.visitedSquares)).toBe(true);
  });
});
