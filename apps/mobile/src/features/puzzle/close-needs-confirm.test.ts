import { describe, expect, it } from "vitest";

import { puzzleCloseNeedsConfirm } from "./close-needs-confirm";

describe("puzzleCloseNeedsConfirm", () => {
  it("closes at once before the first move", () => {
    expect(puzzleCloseNeedsConfirm([])).toBe(false);
  });

  it("asks once the player has made a move", () => {
    expect(puzzleCloseNeedsConfirm(["Qxf7+"])).toBe(true);
  });
});
