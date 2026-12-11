import { useEffect, useRef } from "react";

/**
 * Runs `handOff` once, the first render `ready` is true — how a finished
 * session hands its summary to the result screen.
 *
 * @description
 * `handOff` replaces the session's route (`router.replace`), so "back"
 * cannot re-enter a finished session. The session's state is a new object
 * every render and the effect therefore runs again after each one; the ref
 * keeps the hand-off to a single navigation however often that happens.
 */
export function useHandOffOnce(ready: boolean, handOff: () => void): void {
  const handedOff = useRef(false);
  useEffect(() => {
    if (!ready || handedOff.current) return;
    handedOff.current = true;
    handOff();
  }, [ready, handOff]);
}
