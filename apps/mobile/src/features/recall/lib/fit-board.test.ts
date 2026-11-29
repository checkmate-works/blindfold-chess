import { describe, expect, it } from "vitest";

import { MIN_BOARD_SIZE, fitBoard } from "./fit-board";

const FIXED = 64;

describe("fitBoard", () => {
  it("keeps the width-based board and the pinned footer until everything is measured", () => {
    expect(fitBoard({ screen: 700, progress: 30, keypad: 290 }, FIXED)).toEqual(
      { boardMaxSize: undefined, pinFooter: true },
    );
  });

  it("gives the board what the other parts and the pinned footer leave", () => {
    expect(
      fitBoard({ screen: 700, progress: 30, keypad: 290, footer: 84 }, FIXED),
    ).toEqual({ boardMaxSize: 700 - 84 - 64 - 30 - 290, pinFooter: true });
  });

  it("keeps the footer pinned at exactly the minimum board", () => {
    const screen = MIN_BOARD_SIZE + 84 + 64 + 30 + 290;
    expect(
      fitBoard({ screen, progress: 30, keypad: 290, footer: 84 }, FIXED),
    ).toEqual({ boardMaxSize: MIN_BOARD_SIZE, pinFooter: true });
  });

  it("unpins the footer and gives its height to the board when the minimum does not fit", () => {
    // 82pt short with the footer pinned, as on an iPhone SE.
    const screen = MIN_BOARD_SIZE + 84 + 64 + 30 + 290 - 82;
    expect(
      fitBoard({ screen, progress: 30, keypad: 290, footer: 84 }, FIXED),
    ).toEqual({ boardMaxSize: MIN_BOARD_SIZE + 2, pinFooter: false });
  });

  it("never draws the board below the minimum, scrolling instead", () => {
    expect(
      fitBoard({ screen: 400, progress: 30, keypad: 290, footer: 84 }, FIXED),
    ).toEqual({ boardMaxSize: MIN_BOARD_SIZE, pinFooter: false });
  });
});
