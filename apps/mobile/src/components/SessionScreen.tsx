import type { ComponentProps } from "react";

import { useSessionArrangement } from "../layout";
import { Screen } from "./Screen";

type Props = Omit<ComponentProps<typeof Screen>, "wide" | "fullWindow">;

/**
 * `Screen` for a practice session that hands its board and controls to
 * `SessionPanes`: the content column while the session is stacked, the
 * whole window once it is side by side, where the panes divide the window
 * between them.
 *
 * What the screen draws outside `SessionPanes` (a top bar with the ×, a
 * pinned footer) follows: in the column when stacked, as it always was,
 * and across the window side by side, so the × sits at the window's
 * corner over the board pane the way a navigation bar's does, not at the
 * edge of a column that is no longer there.
 */
export function SessionScreen(props: Props) {
  const { arrangement } = useSessionArrangement();
  return <Screen {...props} fullWindow={arrangement === "sideBySide"} />;
}
