import { describe, expect, it } from "vitest";

import { MIN_BOARD_SIZE, fitBoard } from "./fit-board";

const FIXED = 44;

describe("fitBoard", () => {
  it("keeps the width-based board and the pinned footer until everything is measured", () => {
    expect(
      fitBoard({ screen: 700, progress: 30, feedback: 20, keypad: 290 }, FIXED),
    ).toEqual({ boardMaxSize: undefined, pinFooter: true });
  });

  it("gives the board what the other parts and the pinned footer leave", () => {
    expect(
      fitBoard(
        { screen: 700, progress: 30, feedback: 20, keypad: 290, footer: 84 },
        FIXED,
      ),
    ).toEqual({ boardMaxSize: 700 - 84 - 44 - 30 - 20 - 290, pinFooter: true });
  });

  it("keeps the footer pinned at exactly the minimum board", () => {
    const screen = MIN_BOARD_SIZE + 84 + 44 + 30 + 20 + 290;
    expect(
      fitBoard(
        { screen, progress: 30, feedback: 20, keypad: 290, footer: 84 },
        FIXED,
      ),
    ).toEqual({ boardMaxSize: MIN_BOARD_SIZE, pinFooter: true });
  });

  it("unpins the footer and gives its height to the board when the minimum does not fit", () => {
    // 82pt short with the footer pinned, as on an iPhone SE.
    const screen = MIN_BOARD_SIZE + 84 + 44 + 30 + 20 + 290 - 82;
    expect(
      fitBoard(
        { screen, progress: 30, feedback: 20, keypad: 290, footer: 84 },
        FIXED,
      ),
    ).toEqual({ boardMaxSize: MIN_BOARD_SIZE + 2, pinFooter: false });
  });

  it("gives up board height as the result line grows with the text size", () => {
    // The result line at Dynamic Type's largest accessibility size (20pt x 3.1).
    expect(
      fitBoard(
        { screen: 760, progress: 30, feedback: 62, keypad: 290, footer: 84 },
        FIXED,
      ),
    ).toEqual({ boardMaxSize: 760 - 84 - 44 - 30 - 62 - 290, pinFooter: true });
  });

  it("keeps the submit row out of the home indicator's strip when unpinned", () => {
    // The column pads a 34pt home indicator instead of its own 16pt.
    const screen = MIN_BOARD_SIZE + 84 + 44 + 30 + 20 + 290 - 40;
    expect(
      fitBoard(
        { screen, progress: 30, feedback: 20, keypad: 290, footer: 84 },
        FIXED,
        34 - 16,
      ),
    ).toEqual({
      boardMaxSize: MIN_BOARD_SIZE + 84 - 40 - 18,
      pinFooter: false,
    });
  });

  it("never draws the board below the minimum, scrolling instead", () => {
    expect(
      fitBoard(
        { screen: 400, progress: 30, feedback: 20, keypad: 290, footer: 84 },
        FIXED,
      ),
    ).toEqual({ boardMaxSize: MIN_BOARD_SIZE, pinFooter: false });
  });
});
