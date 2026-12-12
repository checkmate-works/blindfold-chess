import { useMemo, useState } from "react";
import type { ReactNode, Ref } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import type {
  LayoutChangeEvent,
  ScrollViewInstance,
  ScrollViewProps,
  StyleProp,
  ViewStyle,
} from "react-native";

import {
  CONTENT_MAX_WIDTH,
  PaneContext,
  useSessionArrangement,
} from "../layout";
import type { Pane } from "../layout";
import { spacing } from "../theme";

type Props = {
  /** The board, or whatever the session shows in the board's place. */
  board: ReactNode;
  /**
   * What stands above the board on a phone: a progress bar, the question,
   * whose turn it is. Side by side it leads the controls pane instead.
   */
  lead?: ReactNode;
  /**
   * A frame's own row above everything (the hearts and the clock): first
   * on a phone, outside `bodyStyle`, and first in the controls pane side
   * by side.
   */
  top?: ReactNode;
  /** The controls: what comes under the board on a phone. */
  children?: ReactNode;
  /**
   * What is pinned to the bottom edge (a `BottomBar`, the running score):
   * last on a phone, under the scroll view when the session scrolls, and
   * at the foot of the controls pane side by side, so that it does not
   * take height from the board.
   */
  footer?: ReactNode;
  /**
   * Style of the column that holds lead, board and controls when they are
   * stacked: the screen's phone layout (padding, gap). Not applied side by
   * side, where the panes pad themselves the same way on every screen.
   */
  style?: StyleProp<ViewStyle>;
  /**
   * Style of an element around lead and board when stacked, for a screen
   * that lays the two out as one block (centred in the height left over,
   * padded apart from the rows around it). Not applied side by side.
   */
  bodyStyle?: StyleProp<ViewStyle>;
  /** Style of the board's wrapper when stacked (a bleed out of the column's padding). */
  boardStyle?: StyleProp<ViewStyle>;
  /**
   * The session scrolls: stacked, lead, board and controls scroll together
   * as one column; side by side, the board stays put and the controls pane
   * scrolls. The props are the scroll view's own (`style` in `scroll` is
   * the scroll view's, `style` above its content's).
   */
  scroll?: Omit<ScrollViewProps, "contentContainerStyle" | "children"> & {
    ref?: Ref<ScrollViewInstance>;
  };
};

/**
 * The largest board a board pane offers: the content column's width, so a
 * board on a tablet is never bigger than a column of text is wide.
 */
const BOARD_PANE_MAX = CONTENT_MAX_WIDTH;

/** The padding of both panes side by side, and the gap between them. */
const PANE_PADDING = spacing.lg;

/**
 * How much of the window's height the bars above a session take, for the
 * board pane's first frame only: until the pane is laid out its height is
 * not known, and the board is sized from the window's height less this.
 * Too small and the first frame draws a board that is cut off; too large
 * and the board grows by a few points on the second frame, which is the
 * better of the two errors.
 */
const BARS_HEIGHT_GUESS = 140;

/**
 * A practice session's board and its controls, arranged for the window:
 * the board above the controls in a column (a phone, a tablet upright), or
 * the board in a pane on the left and the controls in a pane on the right
 * (a tablet on its side; `layout/session-arrangement.ts` decides).
 *
 * @description
 * A session's screen hands over its three parts and does not learn which
 * arrangement it got. Stacked, the parts are drawn in order — top, lead,
 * board, controls — in the caller's `style`, which is the screen's phone layout,
 * unchanged.
 *
 * Side by side, the board pane takes the window's width less the controls
 * pane (about a phone wide) and offers the board a square as large as the
 * pane's width and height allow, up to `BOARD_PANE_MAX`. The board learns
 * of it through `useContentWidth` and `useBoardSizeLimit` (the pane is a
 * `PaneContext`), so a board that sizes itself from those fills the pane
 * with no code of its own for it. The pane's height is measured: the bars
 * above differ per session (a stack header, a top bar, none), and a board
 * sized from the window's height would run under them.
 *
 * The board is on the left: the controls are then under the right hand of
 * a tablet held by its sides, and the question beside the board reads
 * after it. The controls are centred in the height their pane has above
 * the footer, so they sit beside the board's middle rather than under the
 * top bar.
 *
 * The two arrangements are different trees, so a rotation remounts the
 * board and the controls: state that must survive one (the game, the
 * answer so far) belongs to the screen, above this component, which is
 * where the session hooks keep it.
 */
export function SessionPanes({
  board,
  lead,
  top,
  children,
  footer,
  style,
  bodyStyle,
  boardStyle,
  scroll,
}: Props) {
  const { arrangement, controlsWidth, boardPaneWidth, windowHeight } =
    useSessionArrangement();
  const [boardPaneHeight, setBoardPaneHeight] = useState<number | null>(null);

  // The pane's width is what the board is told its content gets; the limit
  // also counts the pane's height. A board narrower than the pane's width
  // knows from the two that it is not edge to edge and rounds its corners.
  const boardRoomWidth = Math.max(0, boardPaneWidth - PANE_PADDING * 2);
  const boardSide = Math.max(
    0,
    Math.floor(
      Math.min(
        boardRoomWidth,
        (boardPaneHeight ?? windowHeight - BARS_HEIGHT_GUESS) -
          PANE_PADDING * 2,
        BOARD_PANE_MAX,
      ),
    ),
  );
  const boardPane = useMemo<Pane>(
    () => ({ width: boardRoomWidth, boardLimit: boardSide }),
    [boardRoomWidth, boardSide],
  );
  const controlsPane = useMemo<Pane>(
    () => ({ width: controlsWidth }),
    [controlsWidth],
  );

  if (arrangement === "stacked") {
    const body = (
      <>
        {lead}
        {boardStyle ? <View style={boardStyle}>{board}</View> : board}
      </>
    );
    const content = (
      <>
        {top}
        {bodyStyle ? <View style={bodyStyle}>{body}</View> : body}
        {children}
      </>
    );
    return scroll ? (
      <>
        <ScrollView {...scroll} contentContainerStyle={style}>
          {content}
        </ScrollView>
        {footer}
      </>
    ) : (
      <View style={[styles.fill, style]}>
        {content}
        {footer}
      </View>
    );
  }

  const measureBoardPane = (event: LayoutChangeEvent) =>
    setBoardPaneHeight(event.nativeEvent.layout.height);
  const controls = (
    <>
      {top}
      {lead}
      {children}
    </>
  );
  return (
    <View style={styles.panes}>
      <View style={styles.boardPane} onLayout={measureBoardPane}>
        <PaneContext.Provider value={boardPane}>
          <View style={[styles.boardRoom, { width: boardRoomWidth }]}>
            {board}
          </View>
        </PaneContext.Provider>
      </View>
      <View style={{ width: controlsWidth }}>
        <PaneContext.Provider value={controlsPane}>
          {scroll ? (
            <ScrollView
              {...scroll}
              style={styles.fill}
              contentContainerStyle={styles.controlsScroll}
            >
              {controls}
            </ScrollView>
          ) : (
            <View style={styles.controls}>{controls}</View>
          )}
          {footer}
        </PaneContext.Provider>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  panes: {
    flex: 1,
    flexDirection: "row",
  },
  boardPane: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: PANE_PADDING,
  },
  // The board's own wrappers centre it or stretch across this; either way
  // it is drawn in a box of the width it was told it has.
  boardRoom: {
    alignItems: "center",
  },
  controls: {
    flex: 1,
    justifyContent: "center",
    paddingVertical: PANE_PADDING,
  },
  controlsScroll: {
    flexGrow: 1,
    justifyContent: "center",
    paddingVertical: PANE_PADDING,
  },
});
