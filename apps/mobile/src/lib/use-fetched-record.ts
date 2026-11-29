import { useEffect, useRef, useState } from "react";

/**
 * What a detail endpoint answers: the record, `"notFound"` for a 404 (the
 * record does not exist or is not one the app shows), or `"failed"` for
 * anything else.
 */
export type LoadResult<T> = T | "notFound" | "failed";

/**
 * Loads one record for a detail screen (a puzzle's, a featured position's,
 * an announcement's page) and drops an answer that arrives after the screen
 * has moved on to another `key` or unmounted.
 *
 * `state` is `null` until the first answer, then that answer; `loaded` is
 * the record itself once there is one. `load` is called again only when
 * `key` changes, so build `key` from every value `load` reads.
 */
export function useFetchedRecord<T extends object>(
  key: string,
  load: () => Promise<LoadResult<T>>,
): { state: LoadResult<T> | null; loaded: T | null } {
  const [state, setState] = useState<LoadResult<T> | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let cancelled = false;
    void loadRef.current().then((result) => {
      if (!cancelled) setState(result);
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  const loaded = state !== null && typeof state !== "string" ? state : null;
  return { state, loaded };
}
