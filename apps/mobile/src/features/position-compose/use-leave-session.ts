import { useEffect } from "react";
import { useNavigation } from "expo-router";
import type { PositionDraftKind } from "@blindfold-chess/features/position-draft";

import { postScreenNotice } from "../../navigation/screen-notice";
import { composeSessions } from "./use-compose-session";

/**
 * Ends the kind's compose session when this screen has been removed from the
 * stack: by the header's back, the swipe, Android's back, or a pop of several
 * screens. For the screen that started the session, the first of the steps
 * that write a problem or the one that edits a published problem; `owns` is
 * false for a screen that only works on a session another one started.
 *
 * It listens to `removed`. This version of expo-router has no `beforeRemove`,
 * the event older navigation code uses for this, and a listener to it is
 * never called. Unmounting would not do either: the effects' cleanup also
 * runs when React replays them in development. `removed` comes after the
 * screen's cleanup, so unsubscribing waits for the next microtask, and the
 * listener touches nothing of the screen.
 */
export function useLeaveSessionWhenRemoved(
  kind: PositionDraftKind,
  owns = true,
): void {
  const navigation = useNavigation();
  useEffect(() => {
    if (!owns) return;
    const unsubscribe = navigation.addListener("removed", () => {
      if (composeSessions[kind].leave() === "draft") {
        postScreenNotice({ kind: "positionDraftSaved" });
      }
    });
    return () => queueMicrotask(unsubscribe);
  }, [navigation, kind, owns]);
}
