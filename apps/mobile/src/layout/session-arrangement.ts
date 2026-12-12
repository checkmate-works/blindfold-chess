/**
 * How a practice session's board and controls are arranged in the window:
 * `stacked` (the board above its controls, in the content column — every
 * phone, and a tablet held upright) or `sideBySide` (the board in one pane,
 * the question and the input in another — a tablet on its side).
 *
 * **Side by side needs a regular window that is wider than it is tall.**
 * Stacked, a board and a keypad take about a phone's height; an iPad in
 * landscape is 820 tall less its bars, and a board sized for its 640 column
 * leaves the keypad no room there. Beside the board the controls have the
 * window's whole height, and the board is sized by the height it is given
 * rather than by a column's width. A regular window that is taller than
 * wide (an iPad upright, an unfolded foldable) has the height for the
 * stacked arrangement and keeps it.
 *
 * Read only by the shared session frame (`components/SessionPanes.tsx`,
 * `components/SessionScreen.tsx`), like the layout class it derives from
 * (lint `ban/layout-class`): a session's screen hands over its board and
 * its controls and does not learn which arrangement it got.
 */
import { useWindowDimensions } from "react-native";

import { layoutClassFor } from "./layout-class";

export type SessionArrangement = "stacked" | "sideBySide";

type WindowSize = { width: number; height: number };

/** The arrangement of a session in a window of `size`. */
export function sessionArrangementFor({
  width,
  height,
}: WindowSize): SessionArrangement {
  return layoutClassFor(width) === "regular" && width > height
    ? "sideBySide"
    : "stacked";
}

/**
 * The controls pane's share of the window's width, and its limits. The
 * controls were drawn for a phone (the SAN keypad, the coordinate keys), so
 * the pane is about a phone wide: 320 is the narrowest phone they are laid
 * out for, 420 a large one. The board gets the rest.
 */
const CONTROLS_SHARE = 0.4;
const CONTROLS_MIN_WIDTH = 320;
const CONTROLS_MAX_WIDTH = 420;

/** The width of the controls pane beside the board in a window `windowWidth` wide. */
export function sessionControlsWidthFor(windowWidth: number): number {
  return Math.round(
    Math.min(
      CONTROLS_MAX_WIDTH,
      Math.max(CONTROLS_MIN_WIDTH, windowWidth * CONTROLS_SHARE),
    ),
  );
}

/**
 * The session's arrangement in the current window and, for side by side,
 * the widths of its two panes. `windowHeight` is for the board pane's first
 * frame, before it has been laid out and knows its own height.
 */
export function useSessionArrangement(): {
  arrangement: SessionArrangement;
  controlsWidth: number;
  boardPaneWidth: number;
  windowHeight: number;
} {
  const { width, height } = useWindowDimensions();
  const controlsWidth = sessionControlsWidthFor(width);
  return {
    arrangement: sessionArrangementFor({ width, height }),
    controlsWidth,
    boardPaneWidth: width - controlsWidth,
    windowHeight: height,
  };
}
