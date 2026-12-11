import { createContext, useContext } from "react";

/**
 * A pane: a part of the screen that gives its content less than the
 * screen's column. A practice session laid out side by side has two (the
 * board's and the controls'; `components/SessionPanes.tsx`).
 *
 * Inside a pane `useContentWidth` is the pane's width, not the column's.
 * That is what lets a board or a keypad written against "the width my
 * content gets" fit a pane without knowing panes exist; a part that read
 * the window, or carried its own idea of the column, would overflow it.
 */
export type Pane = {
  /** The width the pane gives its content, in points / dp. */
  width: number;
  /**
   * Set by a pane that holds a session's board: the largest board the pane
   * has room for. It replaces the board's own limit (`useBoardSizeLimit`).
   */
  boardLimit?: number;
};

/** The pane the caller is drawn in; null in a screen's ordinary column. */
export const PaneContext = createContext<Pane | null>(null);

/**
 * The largest a board may be drawn: its own limit `ownLimit` in a screen's
 * column, the pane's in a session's board pane.
 *
 * A board caps itself (400 to 448) because in a column it shares the
 * height with its controls: wider than that and the keypad under it leaves
 * the screen. In a board pane nothing is under it and the pane has already
 * been sized to the height there is, so the pane's limit is the right one
 * and the board grows to fill a tablet.
 */
export function useBoardSizeLimit(ownLimit: number): number {
  return useContext(PaneContext)?.boardLimit ?? ownLimit;
}
