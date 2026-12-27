import { describe, expect, it } from "vitest";

import {
  PIECE_VISIBILITY_MODES,
  PIECE_VISIBILITY_PRESETS,
  pieceVisibilityModeOf,
} from "./values";

describe("pieceVisibilityModeOf", () => {
  it.each(PIECE_VISIBILITY_MODES)("reads %s back from its preset", (mode) => {
    expect(pieceVisibilityModeOf(PIECE_VISIBILITY_PRESETS[mode])).toBe(mode);
  });

  it("has no mode for both sides hidden", () => {
    expect(
      pieceVisibilityModeOf({
        showOwnPieces: false,
        showOpponentPieces: false,
      }),
    ).toBeNull();
  });
});
