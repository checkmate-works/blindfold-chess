/** The heights `fitBoard` needs, each measured once it is laid out. */
export type MeasuredHeights = {
  /** The screen under the header: the scroll view and the footer together. */
  screen?: number;
  /** The progress row above the board. */
  progress?: number;
  /**
   * The result line under the board. It is one line of text, so it grows
   * with the system text size (Dynamic Type) and is measured, not assumed.
   */
  feedback?: number;
  /** The SAN keypad. */
  keypad?: number;
  /** The pinned footer, home-indicator padding included. */
  footer?: number;
};

/** Below this the board stops shrinking and the screen scrolls instead. */
export const MIN_BOARD_SIZE = 200;

/**
 * The largest board that leaves the progress, the result line and the
 * keypad on screen above the pinned footer. Their heights depend only on
 * the width and the text size, so the board shrinking never changes what
 * it is fitted to. Unmeasured, the board keeps its width-based size
 * (`boardMaxSize` undefined) and the footer stays pinned, which is how it
 * gets measured.
 *
 * When even a `MIN_BOARD_SIZE` board does not leave room for the footer,
 * the footer is unpinned (`pinFooter` false): its buttons follow the
 * keypad in the scrolling content, and the board takes the height the
 * footer gave back. Both cases are worked out against `screen`, which
 * holds the scroll view and the footer together, so moving the footer does
 * not change what the decision is made on; the footer's height is the one
 * measured while it was pinned.
 *
 * @param fixed - Everything in the scrolling column that is not measured:
 * its padding and the gaps between its parts.
 */
export function fitBoard(
  { screen, progress, feedback, keypad, footer }: MeasuredHeights,
  fixed: number,
): { boardMaxSize: number | undefined; pinFooter: boolean } {
  if (
    screen === undefined ||
    progress === undefined ||
    feedback === undefined ||
    keypad === undefined ||
    footer === undefined
  ) {
    return { boardMaxSize: undefined, pinFooter: true };
  }
  const rest = fixed + progress + feedback + keypad;
  const pinned = Math.floor(screen - footer - rest);
  if (pinned >= MIN_BOARD_SIZE) {
    return { boardMaxSize: pinned, pinFooter: true };
  }
  return {
    boardMaxSize: Math.max(MIN_BOARD_SIZE, Math.floor(screen - rest)),
    pinFooter: false,
  };
}
