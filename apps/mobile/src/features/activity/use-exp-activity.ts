import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";

import { fetchExpActivity, type ExpActivity } from "./activity-api";

export type ExpActivityState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; activity: ExpActivity };

/**
 * The signed-in player's Exp activity, read again whenever the screen comes
 * back into view, so a practice finished in between shows up on return.
 * A reload keeps the chart already drawn until the new answer is in, rather
 * than flashing a spinner over it on every focus.
 */
export function useExpActivity() {
  const [state, setState] = useState<ExpActivityState>({ status: "loading" });

  const load = useCallback(async (isCurrent: () => boolean) => {
    const result = await fetchExpActivity();
    if (!isCurrent()) return;
    setState((prev) => {
      if ("error" in result) {
        // A failed refresh leaves a chart already shown in place.
        return prev.status === "ready" ? prev : { status: "failed" };
      }
      return { status: "ready", activity: result };
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void load(() => active);
      return () => {
        active = false;
      };
    }, [load]),
  );

  const retry = useCallback(() => {
    setState({ status: "loading" });
    void load(() => true);
  }, [load]);

  return { state, retry };
}
