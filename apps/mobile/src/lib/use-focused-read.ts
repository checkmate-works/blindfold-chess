import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import type { LoadResult } from "./use-fetched-record";

/**
 * Reads a record or a list each time the screen gains the focus, so that a
 * change made on another screen (an edit, a block, a deletion) shows on the
 * way back. `useFetchedRecord` is the one to use where a single read will do.
 *
 * `request` names what is asked for, built from every value `read` depends
 * on, or is `null` while nothing may be asked. `result` is `null` until the
 * answer for the current `request` is in: an answer for another record or
 * account is never this one's. A failed read keeps what an earlier one of the
 * same `request` brought, since the screen is better off with it than with an
 * error. `read` may return `null` to leave the focus unanswered.
 *
 * A new `refreshKey` reads again without a focus, as `reload` does; `update`
 * changes what is shown without asking the server.
 */
export function useFocusedRead<T extends object>(
  request: string | null,
  read: () => Promise<LoadResult<T>> | null,
  refreshKey?: number,
): {
  result: LoadResult<T> | null;
  reload: () => void;
  update: (change: (shown: T) => T) => void;
} {
  const [answer, setAnswer] = useState<{
    request: string;
    result: LoadResult<T>;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const readRef = useRef(read);
  readRef.current = read;

  useFocusEffect(
    useCallback(() => {
      if (request === null) return;
      let active = true;
      void readRef.current()?.then((result) => {
        if (!active) return;
        setAnswer((prev) =>
          result === "failed" &&
          prev?.request === request &&
          typeof prev.result === "object"
            ? prev
            : { request, result },
        );
      });
      return () => {
        active = false;
      };
      // `attempt` and `refreshKey` are not read: a new one is a new read.
    }, [request, attempt, refreshKey]), // oxlint-disable-line react/exhaustive-deps
  );

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const update = useCallback(
    (change: (shown: T) => T) =>
      setAnswer((prev) =>
        prev && typeof prev.result === "object"
          ? { ...prev, result: change(prev.result) }
          : prev,
      ),
    [],
  );
  return {
    result:
      request !== null && answer?.request === request ? answer.result : null,
    reload,
    update,
  };
}
