import { useEffect, useRef, type RefObject } from "react";

/**
 * `true` until the component unmounts: what an answer that took a while
 * checks before it sets state or navigates, since its form may have been
 * closed meanwhile.
 */
export function useMountedRef(): RefObject<boolean> {
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  return mounted;
}
